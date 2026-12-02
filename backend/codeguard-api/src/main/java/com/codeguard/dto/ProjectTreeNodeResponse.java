package com.codeguard.dto;

public class ProjectTreeNodeResponse {
    private String name;
    private String path;
    private String type;
    private long size;
    private boolean modified;

    public ProjectTreeNodeResponse(String name, String path, String type, long size, boolean modified) {
        this.name = name;
        this.path = path;
        this.type = type;
        this.size = size;
        this.modified = modified;
    }

    public String getName() { return name; }
    public String getPath() { return path; }
    public String getType() { return type; }
    public long getSize() { return size; }
    public boolean isModified() { return modified; }
}
