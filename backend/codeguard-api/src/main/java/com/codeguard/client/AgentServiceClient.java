package com.codeguard.client;

import com.codeguard.model.Incident;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

@Component
public class AgentServiceClient {

        private final HttpClient httpClient;

        public AgentServiceClient() {
                this.httpClient = HttpClient.newBuilder()
                                .version(HttpClient.Version.HTTP_1_1)
                                .connectTimeout(Duration.ofSeconds(5))
                                .build();
        }

        public String investigate(Incident incident, Long projectId) {
                return investigate(incident, projectId, null);
        }

        public String investigate(Incident incident, Long projectId, String reviewFeedback) {

                String feedbackJson = reviewFeedback == null || reviewFeedback.isBlank()
                                ? "null"
                                : "\"" + escapeJson(reviewFeedback.trim()) + "\"";

                String jsonBody = """
                                {
                                    "incident_id": %d,
                                    "project_id": %d,
                                    "title": "%s",
                                    "description": "%s",
                                    "review_feedback": %s
                                }
                                """.formatted(
                                incident.getId(),
                                projectId,
                                escapeJson(incident.getTitle()),
                                escapeJson(incident.getDescription()),
                                feedbackJson);

                System.out.println();
                System.out.println("========================================");
                System.out.println("CODEGUARD -> AGENT SERVICE");
                System.out.println("HTTP VERSION: HTTP/1.1");
                System.out.println("URL: http://localhost:9000/api/agents/investigate");
                System.out.println("CONTENT-TYPE: application/json");
                System.out.println("BODY:");
                System.out.println(jsonBody);
                System.out.println("========================================");

                HttpRequest request = HttpRequest.newBuilder()
                                .uri(URI.create(
                                                "http://localhost:9000/api/agents/investigate"))
                                .version(HttpClient.Version.HTTP_1_1)
                                .timeout(Duration.ofSeconds(300))
                                .header("Content-Type", "application/json")
                                .header("Accept", "application/json")
                                .POST(
                                                HttpRequest.BodyPublishers.ofString(
                                                                jsonBody,
                                                                StandardCharsets.UTF_8))
                                .build();

                try {

                        HttpResponse<String> response = httpClient.send(
                                        request,
                                        HttpResponse.BodyHandlers.ofString(
                                                        StandardCharsets.UTF_8));

                        System.out.println(
                                        "AGENT STATUS: " + response.statusCode());

                        System.out.println(
                                        "AGENT RESPONSE LENGTH: " + response.body().length());

                        System.out.println(
                                        "AGENT RESPONSE: " + response.body());

                        if (response.statusCode() < 200 ||
                                        response.statusCode() >= 300) {

                                throw new RuntimeException(
                                                "Agent service returned HTTP "
                                                                + response.statusCode()
                                                                + ": "
                                                                + response.body());
                        }

                        return response.body();

                } catch (IOException e) {

                        throw new RuntimeException(
                                        "Failed to connect to CodeGuard Agent Service",
                                        e);

                } catch (InterruptedException e) {

                        Thread.currentThread().interrupt();

                        throw new RuntimeException(
                                        "Agent service request interrupted",
                                        e);
                }
        }

        public String getRuntime() {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://localhost:9000/api/agents/runtime"))
                .timeout(Duration.ofSeconds(10))
                .header("Accept", "application/json")
                .GET().build();
        try {
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new RuntimeException("Agent runtime returned HTTP " + response.statusCode());
            }
            return response.body();
        } catch (IOException e) {
            throw new RuntimeException("Failed to connect to CodeGuard Agent Runtime", e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new RuntimeException("Agent runtime request interrupted", e);
        }
    }

    public String approve(Long incidentId) {

                String url = "http://localhost:9000/api/agents/approve/"
                                + incidentId;

                System.out.println();
                System.out.println("========================================");
                System.out.println("CODEGUARD -> AGENT APPROVAL");
                System.out.println("URL: " + url);
                System.out.println("========================================");

                HttpRequest request = HttpRequest.newBuilder()
                                .uri(URI.create(url))
                                .version(HttpClient.Version.HTTP_1_1)
                                .timeout(Duration.ofSeconds(300))
                                .header("Accept", "application/json")
                                .POST(
                                                HttpRequest.BodyPublishers.noBody())
                                .build();

                try {

                        HttpResponse<String> response = httpClient.send(
                                        request,
                                        HttpResponse.BodyHandlers.ofString(
                                                        StandardCharsets.UTF_8));

                        System.out.println(
                                        "AGENT APPROVAL STATUS: "
                                                        + response.statusCode());

                        System.out.println(
                                        "AGENT APPROVAL RESPONSE: "
                                                        + response.body());

                        if (response.statusCode() < 200 ||
                                        response.statusCode() >= 300) {

                                throw new RuntimeException(
                                                "Agent approval failed with HTTP "
                                                                + response.statusCode()
                                                                + ": "
                                                                + response.body());
                        }

                        return response.body();

                } catch (IOException e) {

                        throw new RuntimeException(
                                        "Failed to connect to CodeGuard Agent Service",
                                        e);

                } catch (InterruptedException e) {

                        Thread.currentThread().interrupt();

                        throw new RuntimeException(
                                        "Agent approval request interrupted",
                                        e);
                }
        }

        private String escapeJson(String value) {

                if (value == null) {
                        return "";
                }

                return value
                                .replace("\\", "\\\\")
                                .replace("\"", "\\\"")
                                .replace("\n", "\\n")
                                .replace("\r", "\\r")
                                .replace("\t", "\\t");
        }
}