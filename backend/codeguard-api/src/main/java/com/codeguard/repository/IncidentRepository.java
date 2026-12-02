package com.codeguard.repository;

import com.codeguard.model.Incident;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface IncidentRepository extends JpaRepository<Incident, Long> {
    @Override
    @EntityGraph(attributePaths = {"project", "team", "assignee"})
    List<Incident> findAll();
}