package com.codeguard.dto;

import com.codeguard.model.Project;
import java.time.LocalDateTime;

public class ProjectResponse {
    private Long id;
    private String name;
    private String repositoryPath;
    private String gitRepositoryUrl;
    private String gitProvider;
    private String gitBaseBranch;
    private String technology;
    private Long teamId;
    private String teamName;
    private LocalDateTime createdAt;

    public ProjectResponse() {}

    public ProjectResponse(Long id, String name, String repositoryPath,
                           String gitRepositoryUrl, String gitProvider,
                           String gitBaseBranch, String technology,
                           Long teamId, String teamName, LocalDateTime createdAt) {
        this.id = id;
        this.name = name;
        this.repositoryPath = repositoryPath;
        this.gitRepositoryUrl = gitRepositoryUrl;
        this.gitProvider = gitProvider;
        this.gitBaseBranch = gitBaseBranch;
        this.technology = technology;
        this.teamId = teamId;
        this.teamName = teamName;
        this.createdAt = createdAt;
    }

    public static ProjectResponse from(Project project) {
        Long teamId = null;
        String teamName = null;
        if (project.getTeam() != null) {
            teamId = project.getTeam().getId();
            teamName = project.getTeam().getName();
        }
        return new ProjectResponse(
                project.getId(), project.getName(), project.getRepositoryPath(),
                project.getGitRepositoryUrl(), project.getGitProvider(),
                project.getGitBaseBranch(), project.getTechnology(),
                teamId, teamName, project.getCreatedAt());
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getRepositoryPath() { return repositoryPath; }
    public String getGitRepositoryUrl() { return gitRepositoryUrl; }
    public String getGitProvider() { return gitProvider; }
    public String getGitBaseBranch() { return gitBaseBranch; }
    public String getTechnology() { return technology; }
    public Long getTeamId() { return teamId; }
    public String getTeamName() { return teamName; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
