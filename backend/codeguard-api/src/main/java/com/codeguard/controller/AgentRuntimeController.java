package com.codeguard.controller;

import com.codeguard.client.AgentServiceClient;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/agent-runtime")
public class AgentRuntimeController {
    private final AgentServiceClient client;
    private final ObjectMapper mapper;

    public AgentRuntimeController(AgentServiceClient client, ObjectMapper mapper) {
        this.client = client;
        this.mapper = mapper;
    }

    @GetMapping
    public ResponseEntity<JsonNode> runtime() throws Exception {
        return ResponseEntity.ok(mapper.readTree(client.getRuntime()));
    }
}
