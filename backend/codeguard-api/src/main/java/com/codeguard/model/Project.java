package com.codeguard.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "projects")
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    /** Local checkout used by CodeGuard for source inspection/validation. */
    @Column(length = 2000)
    private String repositoryPath;

    /** Remote Git repository connected to this CodeGuard project. */
    @Column(length = 2000)
    private String gitRepositoryUrl;

    /** github / gitlab / auto */
    @Column(length = 30)
    private String gitProvider;

    /** Branch from which CodeGuard creates fix branches. */
    @Column(length = 255)
    private String gitBaseBranch;

    private String technology;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id")
    private Team team;

    private LocalDateTime createdAt;

    public Project() {
    }

    public Project(String name, String repositoryPath, String technology) {
        this.name = name;
        this.repositoryPath = repositoryPath;
        this.technology = technology;
        this.createdAt = LocalDateTime.now();
    }

    public Project(
            String name,
            String repositoryPath,
            String technology,
            Team team) {
        this.name = name;
        this.repositoryPath = repositoryPath;
        this.technology = technology;
        this.team = team;
        this.createdAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getRepositoryPath() { return repositoryPath; }
    public String getGitRepositoryUrl() { return gitRepositoryUrl; }
    public String getGitProvider() { return gitProvider; }
    public String getGitBaseBranch() { return gitBaseBranch; }
    public String getTechnology() { return technology; }
    public Team getTeam() { return team; }
    public LocalDateTime getCreatedAt() { return createdAt; }

    public void setRepositoryPath(String repositoryPath) { this.repositoryPath = repositoryPath; }
    public void setGitRepositoryUrl(String gitRepositoryUrl) { this.gitRepositoryUrl = gitRepositoryUrl; }
    public void setGitProvider(String gitProvider) { this.gitProvider = gitProvider; }
    public void setGitBaseBranch(String gitBaseBranch) { this.gitBaseBranch = gitBaseBranch; }
    public void setTechnology(String technology) { this.technology = technology; }
    public void setTeam(Team team) { this.team = team; }
}
