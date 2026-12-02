package com.codeguard.service;

import com.codeguard.model.Project;
import com.codeguard.model.Team;
import com.codeguard.repository.ProjectRepository;
import com.codeguard.repository.TeamRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final TeamRepository teamRepository;

    public ProjectService(
            ProjectRepository projectRepository,
            TeamRepository teamRepository) {

        this.projectRepository = projectRepository;
        this.teamRepository = teamRepository;
    }

    public Project createProject(
            String name,
            String repositoryPath,
            String gitRepositoryUrl,
            String gitProvider,
            String gitBaseBranch,
            String technology,
            Long teamId) {

        Team team = null;
        if (teamId != null) {
            team = teamRepository.findById(teamId).orElse(null);
        }
        if (team == null) {
            team = teamRepository.findAll().stream().findFirst().orElse(null);
        }

        Project project = new Project(
                name,
                repositoryPath == null ? "" : repositoryPath,
                technology,
                team);
        project.setGitRepositoryUrl(gitRepositoryUrl);
        project.setGitProvider(gitProvider);
        project.setGitBaseBranch(gitBaseBranch);

        return projectRepository.save(project);
    }

    public List<Project> getAllProjects() {
        return projectRepository.findAll();
    }

    public Project getProject(Long id) {
        return projectRepository.findById(id)
                .orElseThrow(() -> new RuntimeException(
                        "Project not found: " + id));
    }

    public Project updateProject(Project project) {
        return projectRepository.save(project);
    }

    public void deleteProject(Long id) {
        if (!projectRepository.existsById(id)) {
            throw new RuntimeException("Project not found: " + id);
        }

        projectRepository.deleteById(id);
    }
}