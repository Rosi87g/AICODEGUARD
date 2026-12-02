package com.codeguard.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
public class EmailService {

    private final JavaMailSender mailSender;
    private final String from;

    public EmailService(
            JavaMailSender mailSender,
            @Value("${spring.mail.username:}") String from) {

        this.mailSender = mailSender;
        this.from = from;
    }

    public void sendOtp(
            String email,
            String otp,
            String purpose) {

        SimpleMailMessage message = new SimpleMailMessage();

        if (from != null && !from.isBlank()) {
            message.setFrom(from);
        }

        message.setTo(email);

        if ("SIGNUP".equalsIgnoreCase(purpose)) {

            message.setSubject(
                    "AI CodeGuard - Email Verification OTP");

            message.setText(
                    "Your AI CodeGuard signup verification OTP is: "
                            + otp
                            + "\n\n"
                            + "This OTP will expire in 10 minutes."
                            + "\n\n"
                            + "If you did not request this, please ignore this email.");

        } else {

            message.setSubject(
                    "AI CodeGuard - Login OTP");

            message.setText(
                    "Your AI CodeGuard login OTP is: "
                            + otp
                            + "\n\n"
                            + "This OTP will expire in 10 minutes."
                            + "\n\n"
                            + "If you did not request this, please ignore this email.");
        }

        mailSender.send(message);
    }
}