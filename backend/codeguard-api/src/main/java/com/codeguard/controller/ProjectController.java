package com.codeguard.controller;

import com.codeguard.dto.CreateProjectRequest;
import com.codeguard.dto.ProjectResponse;
import com.codeguard.dto.ProjectFileResponse;
import com.codeguard.dto.ProjectTreeNodeResponse;
import com.codeguard.dto.ProjectFileUpdateRequest;
import com.codeguard.model.Project;
import com.codeguard.service.ProjectService;
import com.codeguard.service.ProjectExplorerService;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

        private final ProjectService projectService;
        private final ProjectExplorerService explorerService;

        public ProjectController(ProjectService projectService, ProjectExplorerService explorerService) {
                this.projectService = projectService;
                this.explorerService = explorerService;
        }

        @DeleteMapping("/{id}")
        public ResponseEntity<Void> deleteProject(@PathVariable Long id) {

                projectService.deleteProject(id);

                return ResponseEntity.noContent().build();
        }

        @PostMapping
        public ResponseEntity<ProjectResponse> createProject(
                        @Valid @RequestBody CreateProjectRequest request) {

                Project project = projectService.createProject(
                                request.getName(),
                                request.getRepositoryPath(),
                                request.getGitRepositoryUrl(),
                                request.getGitProvider(),
                                request.getGitBaseBranch(),
                                request.getTechnology(),
                                request.getTeamId());

                return ResponseEntity.ok(
                                ProjectResponse.from(project));
        }

        @PutMapping("/{id}")
        public ResponseEntity<ProjectResponse> updateProject(
                        @PathVariable Long id,
                        @Valid @RequestBody CreateProjectRequest request) {

                Project project = projectService.getProject(id);

                project.setRepositoryPath(request.getRepositoryPath() == null ? "" : request.getRepositoryPath());
                project.setGitRepositoryUrl(request.getGitRepositoryUrl());
                project.setGitProvider(request.getGitProvider());
                project.setGitBaseBranch(request.getGitBaseBranch());
                project.setTechnology(request.getTechnology());

                return ResponseEntity.ok(
                                ProjectResponse.from(
                                                projectService.updateProject(project)));
        }

        @GetMapping
        public ResponseEntity<List<ProjectResponse>> getProjects() {

                List<ProjectResponse> projects = projectService.getAllProjects()
                                .stream()
                                .map(ProjectResponse::from)
                                .toList();

                return ResponseEntity.ok(projects);
        }

        @GetMapping("/{id}/tree")
        public ResponseEntity<List<ProjectTreeNodeResponse>> getTree(
                        @PathVariable Long id,
                        @RequestParam(defaultValue = "") String path) throws Exception {
                return ResponseEntity.ok(explorerService.list(projectService.getProject(id), path));
        }

        @GetMapping("/{id}/file")
        public ResponseEntity<?> getFile(
                        @PathVariable Long id,
                        @RequestParam String path) throws Exception {
                try {
                        return ResponseEntity.ok(explorerService.read(projectService.getProject(id), path));
                } catch (IllegalArgumentException e) {
                        String msg = e.getMessage() == null ? "File not found." : e.getMessage();
                        int status = msg.startsWith("File not found") ? 404 : 400;
                        return ResponseEntity.status(status).body(Map.of("error", msg));
                }
        }

        @GetMapping("/{id}/summary")
        public ResponseEntity<Map<String, Object>> getSummary(@PathVariable Long id) throws Exception {
                return ResponseEntity.ok(explorerService.summary(projectService.getProject(id)));
        }

        @PatchMapping("/{id}/file")
        public ResponseEntity<ProjectFileResponse> updateFile(
                        @PathVariable Long id,
                        @Valid @RequestBody ProjectFileUpdateRequest request) throws Exception {
                return ResponseEntity.ok(explorerService.write(
                                projectService.getProject(id), request.getPath(), request.getContent()));
        }

        @GetMapping("/check-path")
        public ResponseEntity<Map<String, Object>> checkPath(@RequestParam String path) {
                return ResponseEntity.ok(explorerService.inspectLocalPath(path));
        }

        @PostMapping("/{id}/files")
        @SuppressWarnings("unchecked")
        public ResponseEntity<Map<String, Object>> saveFiles(
                        @PathVariable Long id,
                        @RequestBody Map<String, Object> body) throws Exception {
                List<Map<String, String>> files = (List<Map<String, String>>) body.get("files");
                String repositoryPath = body.get("repositoryPath") == null ? null : String.valueOf(body.get("repositoryPath"));
                return ResponseEntity.ok(explorerService.saveFiles(projectService.getProject(id), files, repositoryPath));
        }

        @PostMapping(value = "/{id}/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
        public ResponseEntity<Map<String, Object>> uploadWorkspace(
                        @PathVariable Long id,
                        @RequestPart("files") MultipartFile[] files,
                        @RequestParam(value = "relativePaths", required = false) List<String> relativePaths,
                        @RequestParam(value = "repositoryPath", required = false) String repositoryPath) throws Exception {
                return ResponseEntity.ok(explorerService.uploadWorkspace(
                                projectService.getProject(id), files, relativePaths, repositoryPath));
        }

        @GetMapping("/{id}")
        public ResponseEntity<ProjectResponse> getProject(
                        @PathVariable Long id) {

                return ResponseEntity.ok(
                                ProjectResponse.from(
                                                projectService.getProject(id)));
        }

}