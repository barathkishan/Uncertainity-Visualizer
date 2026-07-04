package com.montecarlo.controller;

import com.montecarlo.model.Project;
import com.montecarlo.model.Run;
import com.montecarlo.repository.ProjectRepository;
import com.montecarlo.repository.RunRepository;
import com.montecarlo.service.SimulationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/runs")
@CrossOrigin(origins = "http://localhost:5173")
public class RunController {

    @Autowired
    private RunRepository runRepository;

    @Autowired
    private ProjectRepository projectRepository;

    @Autowired
    private SimulationService simulationService;

    @PostMapping
    public Run startRun(@RequestBody Map<String, Object> payload) {
        String projectId = (String) payload.get("projectId");
        String code = (String) payload.get("code");
        int workers = (int) payload.get("workers");
        int timeout = payload.containsKey("timeout") ? (int) payload.get("timeout") : 30;

        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new RuntimeException("Project not found"));

        Run run = new Run();
        run.setProject(project);
        run.setWorkers(workers);
        run = runRepository.save(run);

        simulationService.startSimulation(run, code, timeout);

        return run;
    }

    @GetMapping("/{id}")
    public Run getRun(@PathVariable String id) {
        return runRepository.findById(id).orElseThrow(() -> new RuntimeException("Run not found"));
    }
}
