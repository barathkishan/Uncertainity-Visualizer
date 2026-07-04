package com.montecarlo.service;

import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdToken.Payload;
import com.google.api.client.googleapis.auth.oauth2.GoogleIdTokenVerifier;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

@Service
public class GoogleOAuth2Service {

    @Value("${google.oauth2.client-id}")
    private String clientId;

    public Map<String, String> verifyGoogleToken(String idTokenString) throws GeneralSecurityException, IOException {
        GoogleIdTokenVerifier verifier = new GoogleIdTokenVerifier.Builder(
                new NetHttpTransport(),
                new GsonFactory())
                .setAudience(Collections.singletonList(clientId))
                .build();

        GoogleIdToken idToken = verifier.verify(idTokenString);

        if (idToken != null) {
            Payload payload = idToken.getPayload();

            // Get profile information from payload
            String userId = payload.getSubject();
            String email = payload.getEmail();
            boolean emailVerified = payload.getEmailVerified();
            String name = (String) payload.get("name");
            String pictureUrl = (String) payload.get("picture");
            String givenName = (String) payload.get("given_name");
            String familyName = (String) payload.get("family_name");

            if (!emailVerified) {
                throw new IllegalArgumentException("Email not verified by Google");
            }

            Map<String, String> userInfo = new HashMap<>();
            userInfo.put("googleId", userId);
            userInfo.put("email", email);
            userInfo.put("name", name);
            userInfo.put("pictureUrl", pictureUrl);
            userInfo.put("givenName", givenName);
            userInfo.put("familyName", familyName);

            return userInfo;
        } else {
            throw new IllegalArgumentException("Invalid ID token");
        }
    }
}
