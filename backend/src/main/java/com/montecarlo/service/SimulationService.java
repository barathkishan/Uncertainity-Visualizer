package com.montecarlo.service;

import com.montecarlo.model.Run;
import com.montecarlo.repository.RunRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Service
public class SimulationService {

    @Autowired
    private RunRepository runRepository;

    @Autowired
    private SimpMessagingTemplate messagingTemplate;

    private final ExecutorService executorService = Executors.newCachedThreadPool();

    public void startSimulation(Run run, String code) {
        executorService.submit(() -> {
            try {
                // Save code to a temporary file
                String fileName = "script_" + run.getId() + ".py";
                Path scriptPath = Paths.get("python_scripts", fileName);
                Files.createDirectories(scriptPath.getParent());
                Files.write(scriptPath, code.getBytes());

                // Execute the wrapper script with the user script as argument
                ProcessBuilder pb = new ProcessBuilder("python", "python_scripts/wrapper.py", scriptPath.toString());
                pb.redirectErrorStream(true);
                Process process = pb.start();

                BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream()));
                String line;
                while ((line = reader.readLine()) != null) {
                    // Stream output to WebSocket
                    messagingTemplate.convertAndSend("/topic/run/" + run.getId(), line);
                }

                int exitCode = process.waitFor();
                run.setStatus(exitCode == 0 ? "completed" : "failed");
                runRepository.save(run);

                // Cleanup
                Files.deleteIfExists(scriptPath);

            } catch (Exception e) {
                e.printStackTrace();
                run.setStatus("failed");
                runRepository.save(run);
                messagingTemplate.convertAndSend("/topic/run/" + run.getId(), "Error: " + e.getMessage());
            }
        });
    }
}
