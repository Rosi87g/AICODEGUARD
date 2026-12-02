package com.codeguard.repository;
import com.codeguard.model.Ticket;
import com.codeguard.model.TicketStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface TicketRepository extends JpaRepository<Ticket,Long>{
    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findAllByOrderByCreatedAtDesc();

    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findByStatusOrderByCreatedAtDesc(TicketStatus status);

    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findByPriorityOrderByCreatedAtDesc(String priority);

    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findByAssigneeIdOrderByCreatedAtDesc(Long employeeId);

    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findByReporterIdOrderByCreatedAtDesc(Long employeeId);

    Optional<Ticket> findByTicketNumberIgnoreCase(String ticketNumber);

    @EntityGraph(attributePaths = {"reporter", "project", "assignedTeam", "assignee"})
    List<Ticket> findByReporterEmailIgnoreCaseOrderByCreatedAtDesc(String email);
}
