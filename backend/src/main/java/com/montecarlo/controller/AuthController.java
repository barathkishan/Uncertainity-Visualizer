package com.montecarlo.controller;

import com.montecarlo.model.User;
import com.montecarlo.repository.UserRepository;
import com.montecarlo.service.GoogleOAuth2Service;
import com.montecarlo.service.JwtService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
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

    @Autowired
    private GoogleOAuth2Service googleOAuth2Service;

    @PostMapping("/google")
    public ResponseEntity<?> googleAuth(@RequestBody Map<String, String> payload) {
        try {
            // Get the credential (ID token) from the request
            String credential = payload.get("credential");

            if (credential == null || credential.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Missing credential"));
            }

            // Verify the Google ID token and extract user info
            Map<String, String> userInfo = googleOAuth2Service.verifyGoogleToken(credential);

            String googleId = userInfo.get("googleId");
            String email = userInfo.get("email");
            String name = userInfo.get("name");
            String pictureUrl = userInfo.get("pictureUrl");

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
            boolean updated = false;
            if (!user.getName().equals(name)) {
                user.setName(name);
                updated = true;
            }
            if (pictureUrl != null && !pictureUrl.equals(user.getPictureUrl())) {
                user.setPictureUrl(pictureUrl);
                updated = true;
            }
            if (updated) {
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
                    "pictureUrl", user.getPictureUrl() != null ? user.getPictureUrl() : ""));

            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid token: " + e.getMessage()));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Authentication failed: " + e.getMessage()));
        }
    }
}
