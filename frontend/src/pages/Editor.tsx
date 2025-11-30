import { useState, useRef, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Play, Square, Settings2, Terminal, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Navbar from '@/components/Navbar';
import { animate, stagger } from 'animejs';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

interface EditorPageProps {
  onLogout: () => void;
}

const defaultCode = `// Welcome to Uncertainty Visualizer!
// Write your Monte Carlo simulation code here and execute it with real-time visualization

function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

// Generate Fibonacci sequence
const results = [];
for (let i = 0; i < 20; i++) {
  results.push({
    index: i,
    value: fibonacci(i),
    timestamp: Date.now()
  });
}

return results;
`;

const EditorPage = ({ onLogout }: EditorPageProps) => {
  const [code, setCode] = useState(defaultCode);
  const [isRunning, setIsRunning] = useState(false);
  const [output, setOutput] = useState<string[]>([]);
  const [workers, setWorkers] = useState(4);
  const [timeout, setTimeoutVal] = useState(30);
  const [language, setLanguage] = useState('python');
  const [enableLogging, setEnableLogging] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const projectId = location.state?.projectId;

  const containerRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current) {
      animate(containerRef.current.querySelectorAll('.animate-panel'), {
        translateY: [30, 0],
        opacity: [0, 1],
        delay: stagger(150),
        duration: 800,
        easing: 'easeOutExpo'
      });
    }
  }, []);

  const handleRun = async () => {
    if (!projectId) {
      toast({
        title: "Error",
        description: "No project selected",
        variant: "destructive"
      });
      return;
    }

    setIsRunning(true);
    toast({
      title: "Starting Execution",
      description: `Initializing ${workers} workers...`,
    });

    try {
      const response = await fetch('http://localhost:8080/api/runs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId,
          code,
          workers
        }),
      });

      if (response.ok) {
        const run = await response.json();
        // Navigate to visualize page with run parameters
        navigate('/visualize', {
          state: {
            runId: run.id,
            workers,
            timeout,
            memoryLimit: 512, // Default or from state
            isLive: true
          }
        });
      } else {
        throw new Error('Failed to start run');
      }
    } catch (error) {
      setIsRunning(false);
      toast({
        title: "Error",
        description: "Failed to start execution",
        variant: "destructive"
      });
    }
  };

  const handleStop = () => {
    setIsRunning(false);
    setOutput(prev => [...prev, `[${new Date().toISOString()}] Execution stopped by user`]);
    toast({
      title: "Execution Stopped",
      description: "All workers have been terminated",
      variant: "destructive",
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar isAuthenticated onLogout={onLogout} />

      <div ref={containerRef} className="pt-20 px-4 pb-4">
        <div className="container mx-auto max-w-[1728px]">
          <div className="mb-4">
            <Breadcrumb>
              <BreadcrumbList>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link to="/projects">Projects</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>Editor</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          <div className="grid lg:grid-cols-[1fr_320px] gap-4 h-[calc(100vh-8rem)]">
            {/* Editor Panel */}
            <div className="animate-panel flex flex-col gap-4" style={{ opacity: 0 }}>
              <Card className="flex-1 overflow-hidden border-border bg-card/50 backdrop-blur-sm">
                <div className="h-full flex flex-col">
                  <div className="flex items-center justify-between p-3 border-b border-border">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-destructive" />
                      <div className="w-3 h-3 rounded-full bg-yellow-500" />
                      <div className="w-3 h-3 rounded-full bg-green-500" />
                      <span className="ml-4 text-sm text-muted-foreground">main.{language === 'javascript' ? 'js' : language === 'python' ? 'py' : language}</span>
                    </div>
                    <div className="flex gap-2">
                      {isRunning ? (
                        <Button variant="destructive" size="sm" onClick={handleStop}>
                          <Square className="w-4 h-4 mr-2" />
                          Stop
                        </Button>
                      ) : (
                        <Button variant="glow" size="sm" onClick={handleRun}>
                          <Play className="w-4 h-4 mr-2" />
                          Run
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="flex-1">
                    <Editor
                      height="100%"
                      language={language}
                      value={code}
                      onChange={(value) => setCode(value || '')}
                      theme="vs-dark"
                      options={{
                        fontSize: 14,
                        fontFamily: 'JetBrains Mono, Monaco, Consolas, monospace',
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        padding: { top: 16, bottom: 16 },
                        lineNumbers: 'on',
                        renderLineHighlight: 'all',
                        cursorBlinking: 'smooth',
                        smoothScrolling: true,
                      }}
                    />
                  </div>
                </div>
              </Card>

              {/* Output Panel */}
              <Card className="h-48 border-border bg-card/50 backdrop-blur-sm">
                <div className="h-full flex flex-col">
                  <div className="flex items-center gap-2 p-3 border-b border-border">
                    <Terminal className="w-4 h-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Output</span>
                    {isRunning && <Loader2 className="w-4 h-4 animate-spin text-primary ml-auto" />}
                  </div>
                  <div
                    ref={outputRef}
                    className="flex-1 p-3 overflow-auto font-mono text-sm"
                  >
                    {output.length === 0 ? (
                      <span className="text-muted-foreground">Click "Run" to execute your code...</span>
                    ) : (
                      output.map((line, i) => (
                        <div key={i} className="text-muted-foreground hover:text-foreground transition-colors">
                          {line}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </Card>
            </div>

            {/* Parameters Panel */}
            <Card className="animate-panel border-border bg-card/50 backdrop-blur-sm overflow-auto" style={{ opacity: 0 }}>
              <div className="p-4 border-b border-border">
                <div className="flex items-center gap-2">
                  <Settings2 className="w-5 h-5 text-primary" />
                  <h2 className="font-semibold">Execution Parameters</h2>
                </div>
              </div>

              <div className="p-4 space-y-6">
                {/* Language */}
                <div className="space-y-2">
                  <Label>Language</Label>
                  <Select value={language} onValueChange={setLanguage}>
                    <SelectTrigger className="bg-input border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="python">Python</SelectItem>
                      <SelectItem value="javascript">JavaScript</SelectItem>
                      <SelectItem value="typescript">TypeScript</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Workers */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Number of Workers</Label>
                    <span className="text-sm font-mono text-primary">{workers}</span>
                  </div>
                  <Slider
                    value={[workers]}
                    onValueChange={([v]) => setWorkers(v)}
                    min={1}
                    max={16}
                    step={1}
                    className="py-2"
                  />
                  <p className="text-xs text-muted-foreground">
                    Parallel workers for distributed execution
                  </p>
                </div>

                {/* Timeout */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Timeout (seconds)</Label>
                    <span className="text-sm font-mono text-primary">{timeout}s</span>
                  </div>
                  <Slider
                    value={[timeout]}
                    onValueChange={([v]) => setTimeoutVal(v)}
                    min={5}
                    max={300}
                    step={5}
                    className="py-2"
                  />
                </div>

                {/* Memory Limit */}
                <div className="space-y-2">
                  <Label>Memory Limit (MB)</Label>
                  <Input
                    type="number"
                    defaultValue={512}
                    min={128}
                    max={4096}
                    className="bg-input border-border"
                  />
                </div>

                {/* Enable Logging */}
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Enable Logging</Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Stream logs to output panel
                    </p>
                  </div>
                  <Switch
                    checked={enableLogging}
                    onCheckedChange={setEnableLogging}
                  />
                </div>

                {/* Run Indefinitely */}
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Run Indefinitely</Label>
                    <p className="text-xs text-muted-foreground mt-1">
                      Ignore timeout limit
                    </p>
                  </div>
                  <Switch />
                </div>

                {/* WebSocket Status */}
                <div className="pt-4 border-t border-border">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    <span className="text-sm text-muted-foreground">WebSocket Connected</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-2">
                    ws://localhost:8080/ws
                  </p>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EditorPage;
