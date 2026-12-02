package com.codeguard.config;

import com.codeguard.model.Team;
import com.codeguard.repository.TeamRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Configuration
public class OrganizationDataInitializer {

    @Bean
    CommandLineRunner seedOrganization(TeamRepository teams) {
        return args -> seedTeams(teams);
    }

    @Transactional
    void seedTeams(TeamRepository teams) {

        List<TeamSeed> teamSeeds = List.of(
                new TeamSeed(
                        "Platform Engineering",
                        "Backend platform and core services",
                        "Engineering"),
                new TeamSeed(
                        "Web Applications",
                        "Frontend and full-stack web applications",
                        "Engineering"),
                new TeamSeed(
                        "Data & AI",
                        "AI, ML and data engineering",
                        "Data & AI"),
                new TeamSeed(
                        "QA & Reliability",
                        "Quality assurance, automation and reliability",
                        "Engineering"),
                new TeamSeed(
                        "IT Support",
                        "Internal IT operations and service desk",
                        "IT"));

        for (TeamSeed seed : teamSeeds) {

            Team team = teams.findByName(seed.name())
                    .orElseGet(() -> teams.save(
                            new Team(
                                    seed.name(),
                                    seed.description(),
                                    seed.department(),
                                    "ACTIVE")));

            if (team.getDepartment() == null) {
                team.setDepartment(seed.department());
            }

            if (team.getStatus() == null) {
                team.setStatus("ACTIVE");
            }

            teams.save(team);
        }
    }

    private record TeamSeed(
            String name,
            String description,
            String department) {
    }
}