import ast
import sys
import runpy
import tempfile
import os
import matplotlib.pyplot as plt
import numpy as np


# Helper to find for-loops and assignments inside them


# Enhanced finder: detects assignments and container appends inside for-loops, and also tracks global assignments
class VariableFinder(ast.NodeVisitor):
    def __init__(self):
        self.for_loops = []  # List of dicts: {start_lineno, assignments: [(var, lineno)], appends: [(container, var, lineno)]}
        self.global_assignments = []  # List of (var, lineno)

    def visit_For(self, node):
        assignments = []
        appends = []
        for child in ast.walk(node):
            if isinstance(child, ast.Assign):
                for target in child.targets:
                    if isinstance(target, ast.Name):
                        assignments.append((target.id, child.lineno))
            elif isinstance(child, ast.Call):
                # Detect .append for lists
                if isinstance(child.func, ast.Attribute) and child.func.attr == 'append':
                    # List append: container.append(var)
                    if isinstance(child.func.value, ast.Name) and child.args:
                        container = child.func.value.id
                        arg = child.args[0]
                        if isinstance(arg, ast.Name):
                            appends.append((container, arg.id, child.lineno))
                    # Dict append: results["key"].append(var)
                    elif isinstance(child.func.value, ast.Subscript) and child.args:
                        sub = child.func.value
                        if isinstance(sub.value, ast.Name):
                            key = None
                            # Python >=3.8: ast.Constant
                            if hasattr(sub.slice, 'value'):
                                key = sub.slice.value
                            # Python <3.8: ast.Str
                            elif hasattr(sub.slice, 's'):
                                key = sub.slice.s
                            # ast.Index (older versions)
                            elif isinstance(sub.slice, ast.Index):
                                idxval = sub.slice.value
                                if hasattr(idxval, 'value'):
                                    key = idxval.value
                                elif hasattr(idxval, 's'):
                                    key = idxval.s
                            # ast.Slice (rare, e.g. results[:])
                            elif isinstance(sub.slice, ast.Slice):
                                key = f"slice({repr(sub.slice.lower)}, {repr(sub.slice.upper)}, {repr(sub.slice.step)})"
                            # Fallback: use repr
                            if key is None:
                                try:
                                    key = repr(sub.slice)
                                except Exception:
                                    key = str(sub.slice)
                            container = f"{sub.value.id}[{repr(key)}]"
                            arg = child.args[0]
                            if isinstance(arg, ast.Name):
                                appends.append((container, arg.id, child.lineno))
        self.for_loops.append({'start_lineno': node.lineno, 'assignments': assignments, 'appends': appends})
        self.generic_visit(node)

    def visit_Assign(self, node):
        # Track global assignments
        for target in node.targets:
            if isinstance(target, ast.Name):
                self.global_assignments.append((target.id, node.lineno))


def instrument_code(filename, finder):
    with open(filename, 'r') as f:
        lines = f.readlines()
    # Map assignment line numbers to variable names for for-loops
    assign_map = {}
    append_map = {}
    for loop in finder.for_loops:
        for var, lineno in loop['assignments']:
            assign_map.setdefault(lineno, []).append(var)
        for container, var, lineno in loop['appends']:
            append_map.setdefault(lineno, []).append((container, var))
    
    new_lines = []
    for i, line in enumerate(lines, 1):
        new_lines.append(line)
        # After each assignment in for-loops, inject logging for that variable
        if i in assign_map:
            for var in assign_map[i]:
                indent = ' ' * (len(line) - len(line.lstrip(' ')))
                new_lines.append(f"{indent}if 'loop_logs' not in globals(): loop_logs = dict()\n")
                new_lines.append(f"{indent}loop_logs.setdefault('{var}', []).append({var})\n")
        # After each append in for-loops, inject logging for the container and value
        if i in append_map:
            for container, var in append_map[i]:
                indent = ' ' * (len(line) - len(line.lstrip(' ')))
                safe_container = container.replace("'", "\\'")
                new_lines.append(f"{indent}if 'loop_logs' not in globals(): loop_logs = dict()\n")
                new_lines.append(f"{indent}loop_logs.setdefault(\"{safe_container}\", []).append({var})\n")
    return ''.join(new_lines)


def main(target_file):
    with open(target_file, 'r') as f:
        tree = ast.parse(f.read(), filename=target_file)
    finder = VariableFinder()
    finder.visit(tree)
    
    # Debug: print what was found
    print(f"DEBUG: Found {len(finder.for_loops)} for-loops")
    for loop in finder.for_loops:
        print(f"  Loop at line {loop['start_lineno']}: {len(loop['assignments'])} assignments, {len(loop['appends'])} appends")
    
    instrumented_code = instrument_code(target_file, finder)
    
    # Debug: save instrumented code to see what was generated
    with open('debug_instrumented.py', 'w') as f:
        f.write(instrumented_code)
    print("DEBUG: Instrumented code saved to debug_instrumented.py")
    
    # Save instrumented code to temp file
    with tempfile.NamedTemporaryFile('w', delete=False, suffix='.py') as temp:
        temp.write(instrumented_code)
        temp_file = temp.name
    # Run instrumented code
    globals_dict = {}
    try:
        exec_result = runpy.run_path(temp_file, init_globals=globals_dict)
        globals_dict.update(exec_result)
    finally:
        os.remove(temp_file)
    loop_logs = globals_dict.get('loop_logs', {})
    print(f"DEBUG: loop_logs has {len(loop_logs)} entries")
    # Clean up log keys for user-friendly display
    def extract_varname(logkey):
        # If logkey is like results['profit'], extract 'profit'
        import re
        m = re.match(r".*\['([^']+)'\]", logkey)
        if m:
            return m.group(1)
        return logkey

    if loop_logs:
        cleaned_logs = {extract_varname(k): v for k, v in loop_logs.items()}
        
        # Filter out non-scalar values (arrays, matrices, etc.)
        scalar_logs = {}
        for var, values in cleaned_logs.items():
            try:
                # Check if values are scalar (can be converted to float)
                test_values = [float(v) if not isinstance(v, (list, np.ndarray)) or np.isscalar(v) else None for v in values]
                if all(v is not None for v in test_values[:10]):  # Check first 10
                    scalar_logs[var] = test_values
            except (ValueError, TypeError):
                print(f"Skipping {var}: contains non-scalar values")
        
        if scalar_logs:
            num_vars = len(scalar_logs)
            fig, axes = plt.subplots(num_vars, 1, figsize=(10, 4 * num_vars), squeeze=False)
            for idx, (var, values) in enumerate(scalar_logs.items()):
                # Downsample if more than 1000 points to prevent lag
                if len(values) > 1000:
                    step = len(values) // 1000
                    sampled_values = values[::step]
                    sampled_indices = list(range(0, len(values), step))
                else:
                    sampled_values = values
                    sampled_indices = list(range(len(values)))
                
                ax = axes[idx][0]
                ax.plot(sampled_indices, sampled_values, label=f"{var}")
                ax.set_xlabel('Iteration')
                ax.set_ylabel('Value')
                ax.set_title(f"{var} (mean={np.mean(values):.2f}, std={np.std(values):.2f})")
                ax.legend()
                # Limit y-axis ticks to max 10 for readability
                ax.yaxis.set_major_locator(plt.MaxNLocator(10))
                print(f"{var}: mean={np.mean(values):.4f}, std={np.std(values):.4f}, points={len(values)}, plotted={len(sampled_values)}")
            plt.tight_layout()
            plt.show()
        else:
            print("No scalar variables found to visualize.")
    else:
        print("No for-loop variables detected or logged.")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python analyse_montecarlo.py <target_file.py>")
    else:
        main(sys.argv[1])