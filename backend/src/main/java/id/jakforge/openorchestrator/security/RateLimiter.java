package id.jakforge.openorchestrator.security;

import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pembatas laju di memori, jendela geser per kunci (V27): penerbitan token
 * aplikasi eksternal per IP dan per client ID, dan panggilan /api/external/v1
 * per aplikasi.
 *
 * <p>Satu instance backend; kalau nanti lebih dari satu, batasnya berlaku per
 * instance.
 */
@Component
public class RateLimiter {

    /** Batas jumlah kunci yang diingat: yang paling lama dibuang lebih dulu bila penuh. */
    static final int MAX_KEYS = 50_000;

    private final Map<String, Deque<Long>> windows = new ConcurrentHashMap<>();
    private final Clock clock;

    public RateLimiter(Clock clock) {
        this.clock = clock;
    }

    /** Catat satu kejadian; false kalau sudah melewati {@code limit} dalam {@code window}. */
    public boolean tryAcquire(String key, int limit, Duration window) {
        long now = clock.millis();
        Deque<Long> events = windowOf(key);

        synchronized (events) {
            prune(events, now - window.toMillis());
            if (events.size() >= limit) return false;
            events.addLast(now);
            return true;
        }
    }

    /** Berapa kejadian dalam jendela itu, tanpa mencatat yang baru. */
    public int count(String key, Duration window) {
        Deque<Long> events = windows.get(key);
        if (events == null) return 0;

        synchronized (events) {
            prune(events, clock.millis() - window.toMillis());
            return events.size();
        }
    }

    public void record(String key) {
        Deque<Long> events = windowOf(key);
        synchronized (events) {
            events.addLast(clock.millis());
        }
    }

    public void reset(String key) {
        windows.remove(key);
    }

    private Deque<Long> windowOf(String key) {
        if (windows.size() >= MAX_KEYS) windows.clear();
        return windows.computeIfAbsent(key, k -> new ArrayDeque<>());
    }

    private static void prune(Deque<Long> events, long oldest) {
        while (!events.isEmpty() && events.peekFirst() < oldest) events.pollFirst();
    }
}
