package com.codeguard.dto;

import jakarta.validation.constraints.NotBlank;

public class CreateTicketRequest {
    @NotBlank private String title;
    @NotBlank private String description;
    private Long projectId;
    private String projectName;
    private String category = "SOFTWARE_BUG";
    private String expectedBehavior;
    private String actualBehavior;
    private String stepsToReproduce;
    private String environment;
    private String logs;
    private String reporterName;
    private String reporterEmail;

    public String getTitle(){return title;} public void setTitle(String v){title=v;}
    public String getDescription(){return description;} public void setDescription(String v){description=v;}
    public Long getProjectId(){return projectId;} public void setProjectId(Long v){projectId=v;}
    public String getProjectName(){return projectName;} public void setProjectName(String v){projectName=v;}
    public String getCategory(){return category;} public void setCategory(String v){category=v;}
    public String getExpectedBehavior(){return expectedBehavior;} public void setExpectedBehavior(String v){expectedBehavior=v;}
    public String getActualBehavior(){return actualBehavior;} public void setActualBehavior(String v){actualBehavior=v;}
    public String getStepsToReproduce(){return stepsToReproduce;} public void setStepsToReproduce(String v){stepsToReproduce=v;}
    public String getEnvironment(){return environment;} public void setEnvironment(String v){environment=v;}
    public String getLogs(){return logs;} public void setLogs(String v){logs=v;}
    public String getReporterName(){return reporterName;} public void setReporterName(String v){reporterName=v;}
    public String getReporterEmail(){return reporterEmail;} public void setReporterEmail(String v){reporterEmail=v;}
}
