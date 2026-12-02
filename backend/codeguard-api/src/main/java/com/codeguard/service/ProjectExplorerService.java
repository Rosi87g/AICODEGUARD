package com.codeguard.service;

import com.codeguard.dto.ProjectFileResponse;
import com.codeguard.dto.ProjectTreeNodeResponse;
import com.codeguard.model.Project;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class ProjectExplorerService {
    private static final Set<String> IGNORED = Set.of(
            ".git", "node_modules", "target", "dist", "build", ".next", "coverage", "__pycache__", ".venv"
    );
    private static final Path MANAGED_REPOS_ROOT = Paths.get("D:/AICodeGuard/repos").toAbsolutePath().normalize();
    private final ProjectService projectService;

    public ProjectExplorerService(ProjectService projectService) {
        this.projectService = projectService;
    }

    public List<ProjectTreeNodeResponse> list(Project project, String relativePath) throws IOException {
        if (project.getRepositoryPath() == null || project.getRepositoryPath().isBlank()) {
            return List.of();
        }
        Path root = safeResolve(project.getRepositoryPath(), relativePath);
        if (!Files.isDirectory(root)) {
            return List.of();
        }
        List<ProjectTreeNodeResponse> nodes = new ArrayList<>();
        Set<String> modifiedPaths = getModifiedPathsByGit(project.getRepositoryPath());
        try (Stream<Path> stream = Files.list(root)) {
            stream.filter(p -> !IGNORED.contains(p.getFileName().toString()))
                    .sorted(Comparator.comparing((Path p) -> !Files.isDirectory(p)).thenComparing(p -> p.getFileName().toString().toLowerCase()))
                    .forEach(p -> {
                        String path = normalizeRelative(project.getRepositoryPath(), p);
                        boolean isDir = Files.isDirectory(p);
                        boolean modified = isDir
                                ? modifiedPaths.stream().anyMatch(m -> m.equals(path) || m.startsWith(path + "/"))
                                : modifiedPaths.contains(path);
                        try {
                            nodes.add(new ProjectTreeNodeResponse(
                                    p.getFileName().toString(), path,
                                    isDir ? "directory" : "file",
                                    isDir ? 0 : Files.size(p),
                                    modified));
                        } catch (IOException ignored) { }
                    });
        }
        return nodes;
    }

    public ProjectFileResponse read(Project project, String relativePath) throws IOException {
        Path file = safeResolve(project.getRepositoryPath(), relativePath);
        if (!Files.isRegularFile(file)) throw new IllegalArgumentException("File not found: " + relativePath);
        long size = Files.size(file);
        if (size > 512_000) throw new IllegalArgumentException("File is larger than 512 KB.");
        byte[] bytes = Files.readAllBytes(file);
        String content = new String(bytes, StandardCharsets.UTF_8);
        return new ProjectFileResponse(relativePath, file.getFileName().toString(), language(file.getFileName().toString()), size, content);
    }

    public ProjectFileResponse write(Project project, String relativePath, String content) throws IOException {
        Path file = safeResolve(project.getRepositoryPath(), relativePath);
        if (!Files.isRegularFile(file)) throw new IllegalArgumentException("File not found: " + relativePath);
        if (relativePath == null || relativePath.isBlank()) throw new IllegalArgumentException("File path is required.");
        if (content == null) throw new IllegalArgumentException("File content is required.");
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > 512_000) throw new IllegalArgumentException("File is larger than 512 KB.");

        Path temp = Files.createTempFile(file.getParent(), ".codeguard-edit-", ".tmp");
        try {
            Files.write(temp, bytes, StandardOpenOption.TRUNCATE_EXISTING);
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException ex) {
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(temp);
        }
        return read(project, relativePath);
    }

    public Map<String, Object> inspectLocalPath(String rawPath) {
        if (rawPath == null || rawPath.isBlank()) {
            return Map.of("exists", false, "isDirectory", false, "hasGit", false, "fileCount", 0, "sampleFiles", List.of(), "normalizedPath", "");
        }
        String cleaned = rawPath.replace("file:///", "").replace("file://", "").trim();
        Path dir;
        try {
            dir = Paths.get(cleaned).toAbsolutePath().normalize();
        } catch (Exception e) {
            return Map.of("exists", false, "isDirectory", false, "hasGit", false, "fileCount", 0, "sampleFiles", List.of(), "normalizedPath", cleaned);
        }

        if (!Files.exists(dir) || !Files.isDirectory(dir)) {
            return Map.of("exists", false, "isDirectory", false, "hasGit", false, "fileCount", 0, "sampleFiles", List.of(), "normalizedPath", dir.toString().replace("\\", "/"));
        }

        boolean hasGit = Files.isDirectory(dir.resolve(".git"));
        List<String> samples = new ArrayList<>();
        long count = 0;
        try (Stream<Path> walk = Files.walk(dir, 5)) {
            List<Path> regular = walk.filter(Files::isRegularFile).filter(p -> !ignoredPath(dir.relativize(p))).toList();
            count = regular.size();
            for (int i = 0; i < Math.min(15, regular.size()); i++) {
                samples.add(dir.relativize(regular.get(i)).toString().replace("\\", "/"));
            }
        } catch (IOException ignored) {}

        return Map.of(
                "exists", true,
                "isDirectory", true,
                "hasGit", hasGit,
                "fileCount", count,
                "sampleFiles", samples,
                "normalizedPath", dir.toString().replace("\\", "/")
        );
    }

    public Map<String, Object> saveFiles(Project project, List<Map<String, String>> files, String customRepoPath) throws IOException {
        if (files == null || files.isEmpty()) {
            throw new IllegalArgumentException("At least one code file with content is required.");
        }
        Path root = ensureProjectDirectory(project, customRepoPath, "PASTE_CODE");
        List<String> saved = new ArrayList<>();

        for (Map<String, String> item : files) {
            String relPath = Optional.ofNullable(item.get("path")).orElse("").trim().replace("\\", "/");
            String content = item.get("content");
            if (relPath.isEmpty()) {
                throw new IllegalArgumentException("Every pasted file must have a valid file path (e.g. src/app.py).");
            }
            if (content == null) content = "";

            Path target = safeResolve(root.toString(), relPath);
            Files.createDirectories(target.getParent());
            Files.writeString(target, content, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING);
            saved.add(normalizeRelative(root.toString(), target));
        }

        initAndCommitGit(root, project.getGitBaseBranch(), "CodeGuard: Saved pasted source files");
        return Map.of(
                "projectId", project.getId(),
                "repositoryPath", root.toString().replace("\\", "/"),
                "savedFiles", saved,
                "totalFiles", saved.size()
        );
    }

    public Map<String, Object> uploadWorkspace(Project project, MultipartFile[] files, List<String> relativePaths, String customRepoPath) throws IOException {
        if (files == null || files.length == 0) {
            throw new IllegalArgumentException("Please select a .zip archive or project folder to upload.");
        }

        Path root = ensureProjectDirectory(project, customRepoPath, "ARCHIVE_UPLOAD");
        List<String> saved = new ArrayList<>();

        for (int idx = 0; idx < files.length; idx++) {
            MultipartFile file = files[idx];
            if (file.isEmpty() && files.length == 1 && (file.getOriginalFilename() == null || !file.getOriginalFilename().toLowerCase().endsWith(".zip"))) {
                continue;
            }
            String origName = Optional.ofNullable(file.getOriginalFilename()).orElse("file-" + idx);
            if (origName.toLowerCase().endsWith(".zip")) {
                try (ZipInputStream zis = new ZipInputStream(file.getInputStream())) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        if (entry.isDirectory()) continue;
                        String entryName = entry.getName().replace("\\", "/");
                        if (isIgnoredRelative(entryName)) continue;
                        Path target = safeResolve(root.toString(), entryName);
                        Files.createDirectories(target.getParent());
                        Files.copy(zis, target, StandardCopyOption.REPLACE_EXISTING);
                        saved.add(normalizeRelative(root.toString(), target));
                        zis.closeEntry();
                    }
                }
            } else {
                String rel = (relativePaths != null && idx < relativePaths.size() && relativePaths.get(idx) != null && !relativePaths.get(idx).isBlank())
                        ? relativePaths.get(idx)
                        : origName;
                rel = rel.replace("\\", "/");
                if (isIgnoredRelative(rel)) continue;
                Path target = safeResolve(root.toString(), rel);
                Files.createDirectories(target.getParent());
                try (InputStream in = file.getInputStream()) {
                    Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
                }
                saved.add(normalizeRelative(root.toString(), target));
            }
        }

        if (saved.isEmpty()) {
            throw new IllegalArgumentException("No usable source files were found in the upload.");
        }

        initAndCommitGit(root, project.getGitBaseBranch(), "CodeGuard: Uploaded project workspace");
        return Map.of(
                "projectId", project.getId(),
                "repositoryPath", root.toString().replace("\\", "/"),
                "uploadedCount", saved.size(),
                "files", saved.subList(0, Math.min(25, saved.size()))
        );
    }

    private Path ensureProjectDirectory(Project project, String customRepoPath, String providerLabel) throws IOException {
        String chosen = (customRepoPath != null && !customRepoPath.isBlank())
                ? customRepoPath.trim()
                : project.getRepositoryPath();

        if (chosen == null || chosen.isBlank()) {
            String slug = Optional.ofNullable(project.getName()).orElse("project")
                    .toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
            if (slug.isEmpty()) slug = "project";
            chosen = MANAGED_REPOS_ROOT.resolve(slug + "-" + project.getId()).toString().replace("\\", "/");
        }

        Path root = Paths.get(chosen).toAbsolutePath().normalize();
        Files.createDirectories(root);

        String normalized = root.toString().replace("\\", "/");
        project.setRepositoryPath(normalized);
        if (project.getGitRepositoryUrl() == null || project.getGitRepositoryUrl().isBlank()) {
            project.setGitRepositoryUrl("file://" + normalized);
        }
        if (project.getGitProvider() == null || project.getGitProvider().isBlank()) {
            project.setGitProvider(providerLabel);
        }
        if (project.getGitBaseBranch() == null || project.getGitBaseBranch().isBlank()) {
            project.setGitBaseBranch("main");
        }
        projectService.updateProject(project);
        return root;
    }

    private void initAndCommitGit(Path root, String baseBranch, String message) {
        String branch = (baseBranch != null && !baseBranch.isBlank()) ? baseBranch : "main";
        try {
            if (!Files.isDirectory(root.resolve(".git"))) {
                runGit(root, "init", "-b", branch);
            }
            runGit(root, "config", "user.name", "CodeGuard");
            runGit(root, "config", "user.email", "agent@codeguard.local");
            runGit(root, "add", ".");
            runGit(root, "commit", "-m", message);
        } catch (Exception ignored) {}
    }

    private void runGit(Path cwd, String... args) throws IOException, InterruptedException {
        List<String> cmd = new ArrayList<>();
        cmd.add("git");
        cmd.add("-C");
        cmd.add(cwd.toString());
        cmd.addAll(Arrays.asList(args));
        Process p = new ProcessBuilder(cmd).redirectErrorStream(true).start();
        p.getInputStream().readAllBytes();
        p.waitFor();
    }

    private boolean isIgnoredRelative(String rel) {
        for (String part : rel.split("/")) {
            if (IGNORED.contains(part)) return true;
        }
        return false;
    }

    public Map<String, Object> summary(Project project) throws IOException {
        if (project.getRepositoryPath() == null || project.getRepositoryPath().isBlank()) {
            return Map.of("projectId", project.getId(), "name", project.getName(), "repositoryPath", "", "files", 0L, "directories", 0L, "technology", project.getTechnology() == null ? "" : project.getTechnology());
        }
        Path root = Paths.get(project.getRepositoryPath()).toAbsolutePath().normalize();
        if (!Files.isDirectory(root)) {
            return Map.of("projectId", project.getId(), "name", project.getName(), "repositoryPath", root.toString(), "files", 0L, "directories", 0L, "technology", project.getTechnology() == null ? "" : project.getTechnology());
        }
        final long[] counts = new long[2]; // [0]=files, [1]=dirs (depth <= 2)
        Files.walkFileTree(root, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult preVisitDirectory(Path dir, java.nio.file.attribute.BasicFileAttributes attrs) {
                if (!dir.equals(root)) {
                    String name = dir.getFileName() == null ? "" : dir.getFileName().toString();
                    if (IGNORED.contains(name)) return FileVisitResult.SKIP_SUBTREE;
                    if (root.relativize(dir).getNameCount() <= 2) counts[1]++;
                }
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFile(Path file, java.nio.file.attribute.BasicFileAttributes attrs) {
                counts[0]++;
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFileFailed(Path file, IOException exc) {
                return FileVisitResult.CONTINUE;
            }
        });
        return Map.of("projectId", project.getId(), "name", project.getName(), "repositoryPath", root.toString(), "files", counts[0], "directories", counts[1], "technology", project.getTechnology() == null ? "" : project.getTechnology());
    }

    private Path safeResolve(String rootString, String relativePath) {
        Path root = Paths.get(rootString).toAbsolutePath().normalize();
        String clean = Optional.ofNullable(relativePath).orElse("").replace("\\", "/");
        while (clean.startsWith("/")) clean = clean.substring(1);
        Path resolved = root.resolve(clean).normalize();
        if (!resolved.startsWith(root)) throw new IllegalArgumentException("Path escapes repository root.");
        return resolved;
    }

    private String normalizeRelative(String rootString, Path child) {
        return Paths.get(rootString).toAbsolutePath().normalize().relativize(child.toAbsolutePath().normalize()).toString().replace("\\", "/");
    }

    private boolean ignoredPath(Path p) {
        for (Path part : p) if (IGNORED.contains(part.toString())) return true;
        return false;
    }

    private Set<String> getModifiedPathsByGit(String root) {
        Set<String> modified = new HashSet<>();
        try {
            Process process = new ProcessBuilder("git", "-C", root, "status", "--porcelain")
                    .redirectErrorStream(true).start();
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            process.waitFor();
            for (String line : output.split("\\r?\\n")) {
                if (line.length() >= 4) {
                    String path = line.substring(3).trim();
                    int arrow = path.indexOf(" -> ");
                    if (arrow >= 0) path = path.substring(arrow + 4).trim();
                    if (path.startsWith("\"") && path.endsWith("\"") && path.length() >= 2) {
                        path = path.substring(1, path.length() - 1);
                    }
                    if (!path.isEmpty()) modified.add(path.replace("\\", "/"));
                }
            }
        } catch (Exception ignored) { }
        return modified;
    }

    private String language(String name) {
        int dot = name.lastIndexOf('.');
        if (dot < 0) return "text";
        return switch (name.substring(dot + 1).toLowerCase()) {
            case "js", "jsx" -> "javascript";
            case "ts", "tsx" -> "typescript";
            case "java" -> "java";
            case "py" -> "python";
            case "json" -> "json";
            case "css" -> "css";
            case "html", "htm" -> "html";
            case "md" -> "markdown";
            case "yml", "yaml" -> "yaml";
            case "sql" -> "sql";
            case "sh", "bat", "ps1" -> "shell";
            default -> "text";
        };
    }
}
