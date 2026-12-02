package com.codeguard.dto;

public class AgentRuntimeResponse {
    private final Object data;
    public AgentRuntimeResponse(Object data) { this.data = data; }
    public Object getData() { return data; }
}
