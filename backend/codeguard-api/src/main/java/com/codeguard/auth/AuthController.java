package com.codeguard.auth;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService authService;
    public AuthController(AuthService authService) { this.authService = authService; }

    @PostMapping("/signup")
    public ResponseEntity<AuthResponse> signup(@RequestBody SignupRequest request) { return ResponseEntity.ok(authService.signup(request)); }

    @PostMapping("/signup/verify-otp")
    public ResponseEntity<AuthResponse> verifySignupOtp(@RequestBody VerifyOtpRequest request) { return ResponseEntity.ok(authService.verifySignupOtp(request)); }

    @PostMapping("/signup/resend-otp")
    public ResponseEntity<AuthResponse> resendSignupOtp(@RequestBody java.util.Map<String,String> body) { return ResponseEntity.ok(authService.resendSignupOtp(body.get("email"))); }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@RequestBody LoginRequest request) { return ResponseEntity.ok(authService.login(request)); }

    @PostMapping("/login/verify-otp")
    public ResponseEntity<AuthResponse> verifyLoginOtp(@RequestBody VerifyOtpRequest request) { return ResponseEntity.ok(authService.verifyLoginOtp(request)); }

    @PostMapping("/logout")
    public ResponseEntity<AuthResponse> logout(@RequestHeader(value="Authorization", required=false) String authorization) { return ResponseEntity.ok(authService.logout(extractToken(authorization))); }

    @GetMapping("/me")
    public ResponseEntity<AuthResponse> me(@RequestHeader(value="Authorization", required=false) String authorization) {
        AuthUser user = authService.authenticate(extractToken(authorization));
        return ResponseEntity.ok(new AuthResponse(true, "Authenticated", null, user.getEmail(), user.getRole(),
                user.getEmployee() == null ? null : user.getEmployee().getId(),
                user.getEmployee() == null ? null : user.getEmployee().getEmployeeCode(),
                user.getEmployee() == null ? null : user.getEmployee().getName()));
    }

    private String extractToken(String authorization) {
        if (authorization == null) return null;
        return authorization.startsWith("Bearer ") ? authorization.substring(7) : authorization;
    }
}
