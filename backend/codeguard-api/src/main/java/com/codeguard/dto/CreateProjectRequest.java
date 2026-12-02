package com.codeguard.dto;

import jakarta.validation.constraints.NotBlank;

public class CreateProjectRequest {

    @NotBlank
    private String name;

    /** Optional when the project is connected to a remote Git repository. */
    private String repositoryPath;

    private String gitRepositoryUrl;

    private String gitProvider;

    private String gitBaseBranch;

    private String technology;

    private Long teamId = 1L;

    public CreateProjectRequest() {}

    public String getName() { return name; }
    public String getRepositoryPath() { return repositoryPath; }
    public String getGitRepositoryUrl() { return gitRepositoryUrl; }
    public String getGitProvider() { return gitProvider; }
    public String getGitBaseBranch() { return gitBaseBranch; }
    public String getTechnology() { return technology; }
    public Long getTeamId() { return teamId; }

    public void setName(String name) { this.name = name; }
    public void setRepositoryPath(String repositoryPath) { this.repositoryPath = repositoryPath; }
    public void setGitRepositoryUrl(String gitRepositoryUrl) { this.gitRepositoryUrl = gitRepositoryUrl; }
    public void setGitProvider(String gitProvider) { this.gitProvider = gitProvider; }
    public void setGitBaseBranch(String gitBaseBranch) { this.gitBaseBranch = gitBaseBranch; }
    public void setTechnology(String technology) { this.technology = technology; }
    public void setTeamId(Long teamId) { this.teamId = teamId; }
}
