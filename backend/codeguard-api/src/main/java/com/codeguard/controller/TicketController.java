package com.codeguard.controller;
import com.codeguard.auth.AuthService; import com.codeguard.auth.AuthUser; import com.codeguard.dto.*; import com.codeguard.model.TicketStatus; import com.codeguard.service.TicketService; import jakarta.validation.Valid; import org.springframework.http.ResponseEntity; import org.springframework.web.bind.annotation.*; import java.util.List;
@RestController @RequestMapping("/api/tickets") public class TicketController{
 private final TicketService service; private final AuthService auth;
 public TicketController(TicketService service,AuthService auth){this.service=service;this.auth=auth;}
 @PostMapping public ResponseEntity<TicketResponse> create(@Valid @RequestBody CreateTicketRequest req, @RequestHeader(value="Authorization", required=false) String authorization) {
     AuthUser user = null;
     if (authorization != null && !authorization.isBlank()) {
         try {
             user = auth.authenticate(token(authorization));
         } catch (Exception ignored) {}
     }
     return ResponseEntity.ok(service.create(req, user));
 }
 @GetMapping("/track/{ticketNumber}") public ResponseEntity<TicketResponse> track(@PathVariable String ticketNumber){return ResponseEntity.ok(service.findByTicketNumber(ticketNumber));}
 @GetMapping("/track") public ResponseEntity<List<TicketResponse>> trackByEmail(@RequestParam String email){return ResponseEntity.ok(service.findByReporterEmail(email));}
 @GetMapping public ResponseEntity<List<TicketResponse>> list(@RequestParam(required=false)String status,@RequestParam(required=false)String priority){return ResponseEntity.ok(service.list(status,priority));}
 @GetMapping("/my") public ResponseEntity<List<TicketResponse>> my(@RequestHeader(value="Authorization",required=false)String authorization){return ResponseEntity.ok(service.myTickets(auth.authenticate(token(authorization))));}
 @GetMapping("/submitted") public ResponseEntity<List<TicketResponse>> submitted(@RequestHeader(value="Authorization",required=false)String authorization){return ResponseEntity.ok(service.mySubmittedTickets(auth.authenticate(token(authorization))));}
 @GetMapping("/{id}") public ResponseEntity<TicketResponse> get(@PathVariable Long id){return ResponseEntity.ok(service.get(id));}
 @PatchMapping("/{id}/triage") public ResponseEntity<TicketResponse> triage(@PathVariable Long id,@Valid @RequestBody TriageTicketRequest req){return ResponseEntity.ok(service.triage(id,req));}
 @PatchMapping("/{id}/assign") public ResponseEntity<TicketResponse> assign(@PathVariable Long id,@RequestBody AssignTicketRequest req){return ResponseEntity.ok(service.assign(id,req));}
 @PatchMapping("/{id}/status") public ResponseEntity<TicketResponse> status(@PathVariable Long id,@RequestParam TicketStatus value){return ResponseEntity.ok(service.updateStatus(id,value));}
 @PatchMapping("/{id}/resolve") public ResponseEntity<TicketResponse> resolve(@PathVariable Long id,@RequestBody ResolveTicketRequest req){return ResponseEntity.ok(service.resolve(id,req));}
 @PostMapping("/{id}/incident") public ResponseEntity<TicketResponse> incident(@PathVariable Long id,@RequestBody(required=false) CreateIncidentFromTicketRequest req){return ResponseEntity.ok(service.createIncident(id,req==null?new CreateIncidentFromTicketRequest():req));}
 private String token(String h){if(h==null)return null;return h.startsWith("Bearer ")?h.substring(7):h;}
}
