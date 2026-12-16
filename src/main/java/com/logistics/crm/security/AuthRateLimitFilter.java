package com.logistics.crm.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
public class AuthRateLimitFilter extends OncePerRequestFilter {

    private static final String LOGIN_PATH = "/api/auth/login";
    private static final String REGISTER_PATH = "/api/auth/register-company";
    private static final String REFRESH_PATH = "/api/auth/refresh";
    private static final int CLEANUP_EVERY_N_REQUESTS = 500;

    private final ObjectMapper objectMapper;
    private final Clock clock;

    private final boolean enabled;
    private final long windowMillis;
    private final int loginMaxRequests;
    private final int registerMaxRequests;
    private final int refreshMaxRequests;

    private final ConcurrentHashMap<String, Deque<Long>> requestBuckets = new ConcurrentHashMap<>();
    private final AtomicInteger requestCounter = new AtomicInteger(0);

    public AuthRateLimitFilter(
            ObjectMapper objectMapper,
            Clock clock,
            @Value("${app.rate-limit.enabled:true}") boolean enabled,
            @Value("${app.rate-limit.window-seconds:60}") long windowSeconds,
            @Value("${app.rate-limit.login-max-requests:10}") int loginMaxRequests,
            @Value("${app.rate-limit.register-max-requests:5}") int registerMaxRequests,
            @Value("${app.rate-limit.refresh-max-requests:20}") int refreshMaxRequests
    ) {
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.enabled = enabled;
        this.windowMillis = Math.max(1L, windowSeconds) * 1000L;
        this.loginMaxRequests = Math.max(1, loginMaxRequests);
        this.registerMaxRequests = Math.max(1, registerMaxRequests);
        this.refreshMaxRequests = Math.max(1, refreshMaxRequests);
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        if (!enabled || !"POST".equalsIgnoreCase(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        String normalizedPath = normalizePath(request.getRequestURI());
        Integer limit = resolveLimit(normalizedPath);
        if (limit == null) {
            filterChain.doFilter(request, response);
            return;
        }

        long nowMillis = clock.millis();
        maybeCleanupExpiredBuckets(nowMillis);

        String clientIp = extractClientIp(request);
        String bucketKey = normalizedPath + ":" + clientIp;
        long retryAfterSeconds = checkAndRecord(bucketKey, limit, nowMillis);

        if (retryAfterSeconds > 0) {
            writeTooManyRequests(response, retryAfterSeconds);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private Integer resolveLimit(String path) {
        return switch (path) {
            case LOGIN_PATH -> loginMaxRequests;
            case REGISTER_PATH -> registerMaxRequests;
            case REFRESH_PATH -> refreshMaxRequests;
            default -> null;
        };
    }

    private String normalizePath(String uri) {
        if (uri == null || uri.isEmpty()) {
            return "";
        }
        if (uri.length() > 1 && uri.endsWith("/")) {
            return uri.substring(0, uri.length() - 1);
        }
        return uri;
    }

    private String extractClientIp(HttpServletRequest request) {
        String remoteAddr = request.getRemoteAddr();
        return (remoteAddr != null && !remoteAddr.isBlank()) ? remoteAddr.trim() : "unknown";
    }

    /**
     * @return 0 if allowed; positive retry-after seconds if rate limit exceeded.
     */
    private long checkAndRecord(String bucketKey, int maxRequests, long nowMillis) {
        long[] retryAfter = new long[]{0L};
        requestBuckets.compute(bucketKey, (key, timestamps) -> {
            Deque<Long> deque = (timestamps != null) ? timestamps : new ArrayDeque<>();
            long cutoff = nowMillis - windowMillis;
            while (!deque.isEmpty() && deque.peekFirst() <= cutoff) {
                deque.pollFirst();
            }

            if (deque.size() >= maxRequests) {
                long oldest = deque.peekFirst();
                long waitMillis = (oldest + windowMillis) - nowMillis;
                retryAfter[0] = Math.max(1L, (waitMillis + 999L) / 1000L);
            } else {
                deque.addLast(nowMillis);
            }
            return deque;
        });
        return retryAfter[0];
    }

    private void maybeCleanupExpiredBuckets(long nowMillis) {
        if (requestCounter.incrementAndGet() % CLEANUP_EVERY_N_REQUESTS != 0) {
            return;
        }
        long cutoff = nowMillis - windowMillis;
        for (String key : requestBuckets.keySet()) {
            requestBuckets.computeIfPresent(key, (k, deque) -> {
                while (!deque.isEmpty() && deque.peekFirst() <= cutoff) {
                    deque.pollFirst();
                }
                return deque.isEmpty() ? null : deque;
            });
        }
    }

    private void writeTooManyRequests(HttpServletResponse response, long retryAfterSeconds) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("timestamp", LocalDateTime.now(clock));
        body.put("status", HttpStatus.TOO_MANY_REQUESTS.value());
        body.put("error", "Çox Sayda Sorğu");
        body.put("message", "Çox sayda cəhd edildi. Zəhmət olmasa " + retryAfterSeconds + " saniyə sonra yenidən cəhd edin.");
        objectMapper.writeValue(response.getWriter(), body);
    }

    public void clearBuckets() {
        requestBuckets.clear();
    }
}
