package com.montecarlo.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Value("${cors.allowed-origins}")
    private String allowedOrigins;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
            com.montecarlo.security.JwtAuthenticationFilter jwtAuthenticationFilter,
            com.montecarlo.service.JwtService jwtService,
            com.montecarlo.repository.UserRepository userRepository) throws Exception {
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        // Public endpoints
                        .requestMatchers("/api/auth/**").permitAll()
                        .requestMatchers("/ws/**").permitAll()
                        .requestMatchers("/api/health").permitAll()
                        // All other endpoints require authentication
                        .anyRequest().authenticated())
                .oauth2Login(oauth2 -> oauth2
                        .successHandler((request, response, authentication) -> {
                            // After successful Google OAuth2 authentication, generate JWT and redirect to
                            // frontend
                            try {
                                System.out.println("OAuth2 authentication successful, starting redirect process");

                                Object principal = authentication.getPrincipal();
                                String email = "";
                                String name = "";
                                String picture = "";
                                String googleId = "";

                                if (principal instanceof org.springframework.security.oauth2.core.user.OAuth2User oauth2User) {
                                    email = oauth2User.getAttribute("email");
                                    name = oauth2User.getAttribute("name");
                                    picture = oauth2User.getAttribute("picture");
                                    googleId = oauth2User.getAttribute("sub"); // Google ID is usually in 'sub'
                                    System.out.println("OAuth2 user extracted: email=" + email + ", name=" + name);
                                }

                                // Create or update user in database
                                String finalGoogleId = googleId;
                                String finalEmail = email;
                                String finalName = name;
                                String finalPicture = picture;

                                com.montecarlo.model.User user = userRepository.findByEmail(email)
                                        .orElseGet(() -> {
                                            com.montecarlo.model.User newUser = new com.montecarlo.model.User();
                                            newUser.setEmail(finalEmail);
                                            newUser.setGoogleId(finalGoogleId);
                                            return newUser;
                                        });

                                user.setName(name);
                                user.setPictureUrl(picture);
                                // Ensure googleId is set if it was missing (e.g. existing user)
                                if (user.getGoogleId() == null) {
                                    user.setGoogleId(googleId);
                                }

                                userRepository.save(user);
                                System.out.println("User saved/updated: " + user.getId());

                                // Generate JWT token
                                String token = jwtService.generateToken(user.getId(), user.getEmail(), user.getName());
                                System.out.println("JWT token generated successfully");

                                // URL encode the parameters
                                String encodedName = java.net.URLEncoder.encode(name, "UTF-8");
                                String encodedPicture = java.net.URLEncoder.encode(picture != null ? picture : "",
                                        "UTF-8");
                                String encodedToken = java.net.URLEncoder.encode(token, "UTF-8");

                                // Redirect to frontend with JWT token
                                String redirectUrl = "http://localhost:5173/login?email=" + email
                                        + "&name=" + encodedName
                                        + "&picture=" + encodedPicture
                                        + "&token=" + encodedToken;

                                System.out.println("Redirecting to frontend: " + redirectUrl);
                                response.sendRedirect(redirectUrl);
                            } catch (Exception e) {
                                System.err.println("ERROR in OAuth2 success handler!");
                                e.printStackTrace();
                                try {
                                    response.sendRedirect("http://localhost:5173/login?error=auth_failed");
                                } catch (Exception ex) {
                                    ex.printStackTrace();
                                }
                            }
                        }))
                .addFilterBefore(jwtAuthenticationFilter,
                        org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        configuration.setAllowedOrigins(Arrays.asList(allowedOrigins.split(",")));
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("*"));
        configuration.setAllowCredentials(true);
        configuration.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
