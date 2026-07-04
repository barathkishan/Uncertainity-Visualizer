package com.montecarlo.repository;

import com.montecarlo.model.Run;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface RunRepository extends JpaRepository<Run, String> {
    List<Run> findByProjectIdOrderByStartedAtDesc(String projectId);
}
