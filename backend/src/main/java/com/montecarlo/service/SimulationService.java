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

    public void startSimulation(Run run, String code, int timeout) {
        executorService.submit(() -> {
            long startTime = System.currentTimeMillis();
            StringBuilder outputBuilder = new StringBuilder("[");
            boolean first = true;

            try {
                // Save code to a temporary file
                String fileName = "script_" + run.getId() + ".py";
                Path scriptPath = Paths.get("python_scripts", fileName);
                Files.createDirectories(scriptPath.getParent());
                Files.write(scriptPath, code.getBytes());

                // Execute the wrapper script with the user script as argument
                ProcessBuilder pb = new ProcessBuilder("python", "python_scripts/wrapper.py", scriptPath.toString(),
                        String.valueOf(timeout));
                pb.redirectErrorStream(true);
                Process process = pb.start();

                BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream()));
                String line;
                while ((line = reader.readLine()) != null) {
                    // Stream output to WebSocket
                    messagingTemplate.convertAndSend("/topic/run/" + run.getId(), line);

                    // Collect JSON data
                    if (line.trim().startsWith("{")) {
                        if (!first)
                            outputBuilder.append(",");
                        outputBuilder.append(line);
                        first = false;
                    }
                }

                int exitCode = process.waitFor();
                long endTime = System.currentTimeMillis();
                long durationMs = endTime - startTime;

                outputBuilder.append("]");

                run.setStatus(exitCode == 0 ? "completed" : "failed");
                run.setDuration(formatDuration(durationMs));
                run.setData(outputBuilder.toString());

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

    private String formatDuration(long durationMs) {
        long seconds = durationMs / 1000;
        long minutes = seconds / 60;
        seconds = seconds % 60;
        return String.format("%02d:%02d", minutes, seconds);
    }
}
