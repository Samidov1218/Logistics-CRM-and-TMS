package com.logistics.crm.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

@Slf4j
@Service
public class DeliveryPhotoStorageService {

    public static final long MAX_FILE_SIZE_BYTES = 5L * 1024 * 1024; // 5 MB

    private static final MediaType IMAGE_WEBP = MediaType.parseMediaType("image/webp");

    private static final Map<String, String> ALLOWED_CONTENT_TYPES = Map.of(
            "image/jpeg", "jpg",
            "image/png", "png",
            "image/webp", "webp"
    );

    private final Path uploadRootDir;

    public DeliveryPhotoStorageService(@Value("${app.upload.dir:uploads}") String uploadDir) {
        this.uploadRootDir = Path.of(uploadDir).toAbsolutePath().normalize();
    }

    public record LoadedPhoto(byte[] bytes, MediaType mediaType, String filename) {}

    public String store(Long companyId, Long shipmentId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Şəkil faylı boş ola bilməz!");
        }
        if (file.getSize() > MAX_FILE_SIZE_BYTES) {
            throw new IllegalArgumentException("Şəkil faylının ölçüsü maksimum 5 MB ola bilər!");
        }

        String normalizedContentType = normalizeContentType(file.getContentType());
        String expectedExt = ALLOWED_CONTENT_TYPES.get(normalizedContentType);
        if (expectedExt == null) {
            throw new IllegalArgumentException(
                    "Dəstəklənməyən fayl tipi! Yalnız JPEG (image/jpeg), PNG (image/png) və WEBP (image/webp) şəkilləri qəbul edilir."
            );
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new IllegalStateException("Yüklənən fayl oxuna bilmədi!", e);
        }

        if (bytes.length == 0) {
            throw new IllegalArgumentException("Şəkil faylı boş ola bilməz!");
        }
        if (bytes.length > MAX_FILE_SIZE_BYTES) {
            throw new IllegalArgumentException("Şəkil faylının ölçüsü maksimum 5 MB ola bilər!");
        }

        String detectedExt = detectImageExtension(bytes);
        if (detectedExt == null || !detectedExt.equals(expectedExt)) {
            throw new IllegalArgumentException(
                    "Fayl məzmunu göstərilən şəkil formatına (JPEG, PNG, WEBP) uyğun deyil!"
            );
        }

        Path companyDir = uploadRootDir.resolve("pod").resolve(String.valueOf(companyId)).normalize();
        if (!companyDir.startsWith(uploadRootDir)) {
            throw new IllegalArgumentException("Yanlış fayl yolu!");
        }

        String filename = "shipment_" + shipmentId + "_"
                + UUID.randomUUID().toString().replace("-", "").substring(0, 12)
                + "." + detectedExt;
        Path targetFile = companyDir.resolve(filename).normalize();
        if (!targetFile.startsWith(companyDir)) {
            throw new IllegalArgumentException("Yanlış fayl adı!");
        }

        try {
            Files.createDirectories(companyDir);
            Files.write(targetFile, bytes);
        } catch (IOException e) {
            throw new IllegalStateException("Şəkil serverdə yadda saxlanarkən xəta baş verdi!", e);
        }

        return "uploads/pod/" + companyId + "/" + filename;
    }

    public LoadedPhoto load(String storedPath) {
        if (storedPath == null || storedPath.isBlank()) {
            throw new NoSuchElementException("Bu yük üçün çatdırılma şəkli yüklənməyib!");
        }
        String trimmed = storedPath.trim();
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            throw new NoSuchElementException("Bu yükün şəkli xarici link kimi saxlanıb, server faylı mövcud deyil!");
        }

        Path resolved = resolveStoredPath(trimmed);
        if (resolved == null || !Files.isRegularFile(resolved)) {
            throw new NoSuchElementException("Çatdırılma şəkli faylı tapılmadı!");
        }

        try {
            byte[] bytes = Files.readAllBytes(resolved);
            MediaType mediaType = resolveMediaType(resolved.getFileName().toString());
            return new LoadedPhoto(bytes, mediaType, resolved.getFileName().toString());
        } catch (IOException e) {
            throw new IllegalStateException("Çatdırılma şəkli oxunarkən xəta baş verdi!", e);
        }
    }

    public void deleteQuietly(String storedPath) {
        if (storedPath == null || storedPath.isBlank()) {
            return;
        }
        String trimmed = storedPath.trim();
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            return;
        }
        Path resolved = resolveStoredPath(trimmed);
        if (resolved != null) {
            try {
                Files.deleteIfExists(resolved);
            } catch (IOException e) {
                log.warn("Köhnə POD şəkli silinə bilmədi: {}", resolved, e);
            }
        }
    }

    private Path resolveStoredPath(String storedPath) {
        String normalized = storedPath.replace('\\', '/');
        while (normalized.startsWith("/")) {
            normalized = normalized.substring(1);
        }
        if (normalized.startsWith("uploads/")) {
            normalized = normalized.substring("uploads/".length());
        }
        Path resolved = uploadRootDir.resolve(normalized).normalize();
        if (!resolved.startsWith(uploadRootDir)) {
            return null;
        }
        return resolved;
    }

    private String normalizeContentType(String contentType) {
        if (contentType == null) {
            return "";
        }
        String clean = contentType.trim().toLowerCase(Locale.ROOT);
        int semicolon = clean.indexOf(';');
        if (semicolon >= 0) {
            clean = clean.substring(0, semicolon).trim();
        }
        return clean;
    }

    private String detectImageExtension(byte[] bytes) {
        // JPEG: FF D8 FF
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (bytes.length >= 8
                && (bytes[0] & 0xFF) == 0x89
                && bytes[1] == 0x50
                && bytes[2] == 0x4E
                && bytes[3] == 0x47
                && bytes[4] == 0x0D
                && bytes[5] == 0x0A
                && bytes[6] == 0x1A
                && bytes[7] == 0x0A) {
            return "png";
        }
        // WEBP: "RIFF" + 4 bytes + "WEBP"
        if (bytes.length >= 12
                && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
            return "webp";
        }
        return null;
    }

    private MediaType resolveMediaType(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) {
            return MediaType.IMAGE_PNG;
        }
        if (lower.endsWith(".webp")) {
            return IMAGE_WEBP;
        }
        return MediaType.IMAGE_JPEG;
    }
}
