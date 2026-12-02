package com.codeguard.controller;

import com.codeguard.dto.CreateTeamRequest;
import com.codeguard.dto.TeamResponse;
import com.codeguard.model.Team;
import com.codeguard.service.TeamService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/teams")
public class TeamController {

    private final TeamService teamService;

    public TeamController(TeamService teamService) {
        this.teamService = teamService;
    }

    @PostMapping
    public ResponseEntity<TeamResponse> createTeam(
            @Valid @RequestBody CreateTeamRequest request) {

        Team team = teamService.createTeam(
                request.getName(),
                request.getDescription());

        return ResponseEntity.ok(
                TeamResponse.from(team));
    }

    @GetMapping
    public ResponseEntity<List<TeamResponse>> getTeams() {

        List<TeamResponse> teams = teamService.getAllTeams()
                .stream()
                .map(TeamResponse::from)
                .toList();

        return ResponseEntity.ok(teams);
    }

    @GetMapping("/{id}")
    public ResponseEntity<TeamResponse> getTeam(
            @PathVariable Long id) {

        return ResponseEntity.ok(
                TeamResponse.from(
                        teamService.getTeam(id)));
    }
}