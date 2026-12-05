package com.sheladiya.consultancy.controller;

import com.sheladiya.consultancy.dto.response.ApiResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class HealthController {

    private static final Logger logger = LoggerFactory.getLogger(HealthController.class);

    private final JdbcTemplate jdbcTemplate;

    public HealthController(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * Public keep-alive health check endpoint (GET /api/health).
     * Runs SELECT 1 against PostgreSQL and returns HTTP 200 {"status": "UP", "db": "connected"}
     * or HTTP 503 on failure.
     */
    @GetMapping({"/api/health", "/health"})
    public ResponseEntity<Map<String, Object>> keepAliveHealth() {
        Map<String, Object> body = new LinkedHashMap<>();
        try {
            Integer result = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            if (result != null && result == 1) {
                body.put("status", "UP");
                body.put("db", "connected");
                return ResponseEntity.ok(body);
            }
            logger.error("[HealthController] Database ping returned unexpected result: {}", result);
            body.put("status", "DOWN");
            body.put("db", "disconnected");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        } catch (Exception ex) {
            logger.error("[HealthController] Database health check failed: {}", ex.getMessage(), ex);
            body.put("status", "DOWN");
            body.put("db", "disconnected");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(body);
        }
    }

    /**
     * Detailed API v1 health check endpoint (GET /api/v1/health).
     */
    @GetMapping("/api/v1/health")
    public ResponseEntity<ApiResponse<Map<String, Object>>> healthCheck() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("service", "Sheladiya Consultancy API");
        status.put("version", "1.0.0");
        status.put("motto", "Truth • Honesty • Discipline");

        try {
            Integer result = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            if (result != null && result == 1) {
                status.put("status", "UP");
                status.put("db", "connected");
                return ResponseEntity.ok(ApiResponse.ok(status));
            }
            logger.error("[HealthController] v1 Database ping returned unexpected result: {}", result);
            status.put("status", "DOWN");
            status.put("db", "disconnected");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(new ApiResponse<>(false, "Database check failed", status));
        } catch (Exception ex) {
            logger.error("[HealthController] v1 Database health check failed: {}", ex.getMessage(), ex);
            status.put("status", "DOWN");
            status.put("db", "disconnected");
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                    .body(new ApiResponse<>(false, "Database connection failed: " + ex.getMessage(), status));
        }
    }
}
