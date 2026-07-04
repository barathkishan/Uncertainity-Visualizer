//package com.montecarlo.security;
//
//import com.montecarlo.model.User;
//import io.jsonwebtoken.*;
//import io.jsonwebtoken.security.Keys;
//import lombok.extern.slf4j.Slf4j;
//import org.springframework.beans.factory.annotation.Value;
//import org.springframework.stereotype.Component;
//import java.util.*;
//
//@Slf4j
//@Component
//public class JwtTokenProvider {
//
//    @Value("${app.jwt.secret}")
//    private String jwtSecret;
//
//    @Value("${app.jwt.expiration}")
//    private long jwtExpiration;
//
//    public String generateToken(User user) {
//        return Jwts.builder()
//                .subject(user.getId())
//                .claim("email", user.getEmail())
//                .claim("name", user.getName())
//                .issuedAt(new Date())
//                .expiration(new Date(System.currentTimeMillis() + jwtExpiration))
//                .signWith(Keys.hmacShaKeyFor(jwtSecret.getBytes()), SignatureAlgorithm.HS512)
//                .compact();
//    }
//
//    public String getUserIdFromToken(String token) {
//        return getClaims(token).getSubject();
//    }
//
//    public String getEmailFromToken(String token) {
//        return (String) getClaims(token).get("email");
//    }
//
//    public boolean validateToken(String token) {
//        try {
//            Jwts.parser()
//                    .verifyWith(Keys.hmacShaKeyFor(jwtSecret.getBytes()))
//                    .build()
//                    .parseSignedClaims(token);
//            return true;
//        } catch (ExpiredJwtException e) {
//            log.error("JWT token is expired: {}", e);
//        } catch (UnsupportedJwtException e) {
//            log.error("JWT token is unsupported: {}", e);
//        } catch (MalformedJwtException e) {
//            log.error("Invalid JWT token: {}", e);
//        } catch (SignatureException e) {
//            log.error("Invalid JWT signature: {}", e);
//        } catch (IllegalArgumentException e) {
//            log.error("JWT claims string is empty: {}", e);
//        }
//        return false;
//    }
//
//    private Claims getClaims(String token) {
//        return Jwts.parser()
//                .verifyWith(Keys.hmacShaKeyFor(jwtSecret.getBytes()))
//                .build()
//                .parseSignedClaims(token)
//                .getPayload();
//    }
//}
