package com.codeguard.dto;

import com.codeguard.model.Team;

public class TeamResponse {
    private Long id;
    private String name;
    private String description;
    private String department;
    private String status;

    public TeamResponse() {}

    public TeamResponse(Long id, String name, String description, String department, String status) {
        this.id = id;
        this.name = name;
        this.description = description;
        this.department = department;
        this.status = status;
    }

    public static TeamResponse from(Team team) {
        return new TeamResponse(
                team.getId(),
                team.getName(),
                team.getDescription(),
                team.getDepartment(),
                team.getStatus()
        );
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public String getDepartment() { return department; }
    public String getStatus() { return status; }
}
