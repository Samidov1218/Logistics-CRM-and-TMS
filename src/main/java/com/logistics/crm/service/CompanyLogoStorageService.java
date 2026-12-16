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
public class CompanyLogoStorageService {

    public static final long MAX_LOGO_SIZE_BYTES = 2L * 1024 * 1024; // 2 MB

    private static final MediaType IMAGE_WEBP = MediaType.parseMediaType("image/webp");

    private static final Map<String, String> ALLOWED_CONTENT_TYPES = Map.of(
            "image/jpeg", "jpg",
            "image/png", "png",
            "image/webp", "webp"
    );

    private final Path uploadRootDir;

    public CompanyLogoStorageService(@Value("${app.upload.dir:uploads}") String uploadDir) {
        this.uploadRootDir = Path.of(uploadDir).toAbsolutePath().normalize();
    }

    public record LoadedLogo(byte[] bytes, MediaType mediaType, String filename) {}

    public String store(Long companyId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Loqo faylı boş ola bilməz!");
        }
        if (file.getSize() > MAX_LOGO_SIZE_BYTES) {
            throw new IllegalArgumentException("Şirkət loqosunun ölçüsü maksimum 2 MB ola bilər!");
        }

        String normalizedContentType = normalizeContentType(file.getContentType());
        String expectedExt = ALLOWED_CONTENT_TYPES.get(normalizedContentType);
        if (expectedExt == null) {
            throw new IllegalArgumentException(
                    "Dəstəklənməyən loqo formatı! Yalnız PNG (image/png), JPEG (image/jpeg) və WEBP (image/webp) qəbul edilir."
            );
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new IllegalStateException("Yüklənən loqo faylı oxuna bilmədi!", e);
        }

        if (bytes.length == 0) {
            throw new IllegalArgumentException("Loqo faylı boş ola bilməz!");
        }
        if (bytes.length > MAX_LOGO_SIZE_BYTES) {
            throw new IllegalArgumentException("Şirkət loqosunun ölçüsü maksimum 2 MB ola bilər!");
        }

        String detectedExt = detectImageExtension(bytes);
        if (detectedExt == null || !detectedExt.equals(expectedExt)) {
            throw new IllegalArgumentException(
                    "Loqo faylının məzmunu göstərilən şəkil formatına (PNG, JPEG, WEBP) uyğun deyil!"
            );
        }

        Path companyDir = uploadRootDir.resolve("logos").resolve(String.valueOf(companyId)).normalize();
        if (!companyDir.startsWith(uploadRootDir)) {
            throw new IllegalArgumentException("Yanlış fayl yolu!");
        }

        String filename = "logo_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12) + "." + detectedExt;
        Path targetFile = companyDir.resolve(filename).normalize();
        if (!targetFile.startsWith(companyDir)) {
            throw new IllegalArgumentException("Yanlış fayl adı!");
        }

        try {
            Files.createDirectories(companyDir);
            Files.write(targetFile, bytes);
        } catch (IOException e) {
            throw new IllegalStateException("Şirkət loqosu serverdə yadda saxlanarkən xəta baş verdi!", e);
        }

        return "uploads/logos/" + companyId + "/" + filename;
    }

    public LoadedLogo load(String storedPath) {
        if (storedPath == null || storedPath.isBlank()) {
            throw new NoSuchElementException("Bu şirkət üçün loqo yüklənməyib!");
        }

        Path resolved = resolveStoredPath(storedPath.trim());
        if (resolved == null || !Files.isRegularFile(resolved)) {
            throw new NoSuchElementException("Şirkət loqosu faylı tapılmadı!");
        }

        try {
            byte[] bytes = Files.readAllBytes(resolved);
            MediaType mediaType = resolveMediaType(resolved.getFileName().toString());
            return new LoadedLogo(bytes, mediaType, resolved.getFileName().toString());
        } catch (IOException e) {
            throw new IllegalStateException("Şirkət loqosu oxunarkən xəta baş verdi!", e);
        }
    }

    public byte[] loadBytesOrNull(String storedPath) {
        if (storedPath == null || storedPath.isBlank()) {
            return null;
        }
        Path resolved = resolveStoredPath(storedPath.trim());
        if (resolved == null || !Files.isRegularFile(resolved)) {
            return null;
        }
        try {
            return Files.readAllBytes(resolved);
        } catch (IOException e) {
            log.warn("PDF üçün şirkət loqosu oxuna bilmədi: {}", resolved, e);
            return null;
        }
    }

    public void deleteQuietly(String storedPath) {
        if (storedPath == null || storedPath.isBlank()) {
            return;
        }
        Path resolved = resolveStoredPath(storedPath.trim());
        if (resolved != null) {
            try {
                Files.deleteIfExists(resolved);
            } catch (IOException e) {
                log.warn("Köhnə şirkət loqosu silinə bilmədi: {}", resolved, e);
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
        if (bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF) {
            return "jpg";
        }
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
