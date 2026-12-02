package com.codeguard.service;

import com.codeguard.model.Incident;
import com.codeguard.model.IncidentHistory;
import com.codeguard.repository.IncidentHistoryRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class IncidentHistoryService {

    private final IncidentHistoryRepository repository;

    public IncidentHistoryService(
            IncidentHistoryRepository repository) {

        this.repository = repository;
    }

    public IncidentHistory record(
            Incident incident,
            String action,
            String details) {

        return repository.save(
                new IncidentHistory(
                        incident,
                        action,
                        details));
    }

    public List<IncidentHistory> getHistory(
            Long incidentId) {

        return repository
                .findByIncidentIdOrderByCreatedAtAsc(
                        incidentId);
    }
}