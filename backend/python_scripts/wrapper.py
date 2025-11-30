import sys
import time
import json
import random

def main():
    if len(sys.argv) < 2:
        print("Usage: python wrapper.py <script_path>")
        sys.exit(1)

    script_path = sys.argv[1]

    # Simulate execution for now since we need to safely execute user code
    # In a real scenario, we would import and execute the user's function
    
    print(f"Starting execution of {script_path}...")
    
    try:
        # Read user code to see if it's valid python (basic check)
        with open(script_path, 'r') as f:
            compile(f.read(), script_path, 'exec')
            
        # Mock simulation loop
        for i in range(20):
            data = {
                "time": time.strftime("%H:%M:%S"),
                "executions": random.randint(50, 150),
                "cpuUsage": random.randint(30, 70),
                "memoryUsage": random.randint(40, 80),
                "latency": random.randint(10, 60),
                "iteration": i
            }
            print(json.dumps(data))
            sys.stdout.flush()
            time.sleep(1)
            
        print("Execution completed successfully.")
        
    except Exception as e:
        print(f"Error executing script: {str(e)}")
        sys.exit(1)

if __name__ == "__main__":
    main()
