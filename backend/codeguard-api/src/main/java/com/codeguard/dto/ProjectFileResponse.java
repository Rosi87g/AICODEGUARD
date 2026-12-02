package com.codeguard.dto;

public class ProjectFileResponse {
    private String path;
    private String name;
    private String language;
    private long size;
    private String content;

    public ProjectFileResponse(String path, String name, String language, long size, String content) {
        this.path = path;
        this.name = name;
        this.language = language;
        this.size = size;
        this.content = content;
    }

    public String getPath() { return path; }
    public String getName() { return name; }
    public String getLanguage() { return language; }
    public long getSize() { return size; }
    public String getContent() { return content; }
}
