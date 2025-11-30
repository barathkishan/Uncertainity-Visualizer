package com.montecarlo.controller;

import com.montecarlo.model.User;
import com.montecarlo.repository.UserRepository;
import com.montecarlo.service.JwtService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "*")
public class AuthController {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private JwtService jwtService;

    @PostMapping("/google")
    public ResponseEntity<?> googleAuth(@RequestBody Map<String, String> payload) {
        try {
            // In a production app, verify the Google ID token here
            // For now, we'll accept the credential and extract info from the frontend
            String credential = payload.get("credential");
            String email = payload.get("email");
            String name = payload.get("name");
            String pictureUrl = payload.get("pictureUrl");
            String googleId = payload.get("googleId");

            // Find or create user
            User user = userRepository.findByGoogleId(googleId)
                    .orElseGet(() -> {
                        User newUser = new User();
                        newUser.setGoogleId(googleId);
                        newUser.setEmail(email);
                        newUser.setName(name);
                        newUser.setPictureUrl(pictureUrl);
                        return userRepository.save(newUser);
                    });

            // Update user info if changed
            if (!user.getName().equals(name) || !user.getPictureUrl().equals(pictureUrl)) {
                user.setName(name);
                user.setPictureUrl(pictureUrl);
                userRepository.save(user);
            }

            // Generate JWT token
            String token = jwtService.generateToken(user.getId(), user.getEmail(), user.getName());

            // Return token and user info
            Map<String, Object> response = new HashMap<>();
            response.put("token", token);
            response.put("user", Map.of(
                    "id", user.getId(),
                    "email", user.getEmail(),
                    "name", user.getName(),
                    "pictureUrl", user.getPictureUrl()
            ));

            return ResponseEntity.ok(response);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
