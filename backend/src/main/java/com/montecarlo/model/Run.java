package com.montecarlo.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@Entity
@Table(name = "runs")
public class Run {
    @Id
    private String id;

    private String status; // pending, running, completed, failed
    private LocalDateTime startedAt;
    private String duration;
    private int workers;

    @Column(columnDefinition = "TEXT")
    private String data; // Stores simulation output as JSON

    @ManyToOne
    @JoinColumn(name = "project_id")
    @JsonIgnore
    private Project project;

    @PrePersist
    protected void onCreate() {
        if (id == null) {
            id = java.util.UUID.randomUUID().toString();
        }
        if (startedAt == null) {
            startedAt = LocalDateTime.now();
        }
        if (status == null) {
            status = "pending";
        }
    }

}
