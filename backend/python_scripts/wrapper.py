import sys
import time
import json
import random
import importlib.util
import os
import psutil

def main():
    if len(sys.argv) < 2:
        print("Usage: python wrapper.py <script_path>")
        sys.exit(1)

    script_path = sys.argv[1]
    
    # Get process for resource monitoring
    process = psutil.Process(os.getpid())

    print(f"Starting execution of {script_path}...")
    
    try:
        # Load the user module
        spec = importlib.util.spec_from_file_location("user_module", script_path)
        if spec is None or spec.loader is None:
             raise ImportError(f"Could not load script from {script_path}")
             
        user_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(user_module)
        
        if not hasattr(user_module, 'simulation'):
            print("Error: 'simulation' function not found in script.")
            sys.exit(1)
            
        simulation_func = user_module.simulation
            
        # Run simulation loop
        timeout = int(sys.argv[2]) if len(sys.argv) > 2 else 30
        start_time_global = time.time()
        i = 0
        
        while (time.time() - start_time_global) < timeout:
            start_time = time.time()
            
            # Execute user function
            result = simulation_func()
            
            end_time = time.time()
            duration_ms = (end_time - start_time) * 1000
            
            # Collect metrics
            cpu_percent = process.cpu_percent(interval=None)
            memory_info = process.memory_info()
            memory_percent = process.memory_percent()
            
            data = {
                "time": time.strftime("%H:%M:%S"),
                "executions": i + 1,
                "cpuUsage": round(cpu_percent, 2),
                "memoryUsage": round(memory_percent, 2),
                "latency": round(duration_ms, 2),
                "result": result,
                "iteration": i
            }
            
            print(json.dumps(data))
            sys.stdout.flush()
            
            # Small delay to prevent flooding if simulation is too fast
            if duration_ms < 100:
                time.sleep(0.1)
                
            i += 1
            
        print("Execution completed successfully.")
        
    except Exception as e:
        print(f"Error executing script: {str(e)}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == "__main__":
    main()
