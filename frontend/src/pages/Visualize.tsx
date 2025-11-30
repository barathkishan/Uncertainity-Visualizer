import { useState, useEffect, useRef } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Activity, TrendingUp, Cpu, Clock, RefreshCw, Pause, Play, Zap } from 'lucide-react';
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

interface VisualizeProps {
  onLogout: () => void;
}

const Visualize = ({ onLogout }: VisualizeProps) => {
  const location = useLocation();
  const [data, setData] = useState<any[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [chartType, setChartType] = useState('line');
  const containerRef = useRef<HTMLDivElement>(null);

  // Check for live run state
  useEffect(() => {
    if (location.state?.isLive) {
      setIsStreaming(true);
      setData([]); // Start fresh
    }
  }, [location.state]);

  useEffect(() => {
    if (containerRef.current) {
      animate(containerRef.current.querySelectorAll('.animate-card'), {
        translateY: [20, 0],
        opacity: [0, 1],
        delay: stagger(100),
        duration: 600,
        ease: 'outExpo'
      });
    }
  }, []);

  // Simulate real-time data streaming
  useEffect(() => {
    if (!isStreaming) return;

    const interval = setInterval(() => {
      setData(prev => {
        const newPoint = {
          time: new Date().toLocaleTimeString(),
          executions: Math.floor(Math.random() * 100) + 50,
          cpuUsage: Math.floor(Math.random() * 40) + 30,
          memoryUsage: Math.floor(Math.random() * 30) + 40,
          latency: Math.floor(Math.random() * 50) + 10,
        };
        const newData = [...prev, newPoint];
        return newData.slice(-50); // Keep last 50 points for better density
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isStreaming]);

  const stats = [
    { label: 'Total Executions', value: '1,247', icon: Activity, color: 'text-primary' },
    { label: 'Avg. Latency', value: '32ms', icon: Clock, color: 'text-accent' },
    { label: 'CPU Usage', value: '45%', icon: Cpu, color: 'text-green-500' },
    { label: 'Success Rate', value: '99.2%', icon: TrendingUp, color: 'text-yellow-500' },
  ];

  const renderChart = () => {
    const commonProps = {
      data,
      margin: { top: 10, right: 30, left: 0, bottom: 0 }
    };

    switch (chartType) {
      case 'area':
        return (
          <AreaChart {...commonProps}>
            <defs>
              <linearGradient id="execGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(262, 83%, 58%)" stopOpacity={0.4} />
                <stop offset="95%" stopColor="hsl(262, 83%, 58%)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(280, 100%, 70%)" stopOpacity={0.4} />
                <stop offset="95%" stopColor="hsl(280, 100%, 70%)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(230, 25%, 20%)" />
            <XAxis dataKey="time" stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <YAxis stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(230, 25%, 10%)',
                border: '1px solid hsl(230, 25%, 20%)',
                borderRadius: '8px'
              }}
            />
            <Legend />
            <Area type="monotone" dataKey="executions" stroke="hsl(262, 83%, 58%)" fill="url(#execGradient)" name="Executions" />
            <Area type="monotone" dataKey="cpuUsage" stroke="hsl(280, 100%, 70%)" fill="url(#cpuGradient)" name="CPU %" />
          </AreaChart>
        );
      case 'bar':
        return (
          <BarChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(230, 25%, 20%)" />
            <XAxis dataKey="time" stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <YAxis stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(230, 25%, 10%)',
                border: '1px solid hsl(230, 25%, 20%)',
                borderRadius: '8px'
              }}
            />
            <Legend />
            <Bar dataKey="executions" fill="hsl(262, 83%, 58%)" name="Executions" radius={[4, 4, 0, 0]} />
            <Bar dataKey="latency" fill="hsl(280, 100%, 70%)" name="Latency (ms)" radius={[4, 4, 0, 0]} />
          </BarChart>
        );
      default:
        return (
          <LineChart {...commonProps}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(230, 25%, 20%)" />
            <XAxis dataKey="time" stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <YAxis stroke="hsl(215, 20%, 65%)" fontSize={12} />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(230, 25%, 10%)',
                border: '1px solid hsl(230, 25%, 20%)',
                borderRadius: '8px'
              }}
            />
            <Legend />
            <Line type="monotone" dataKey="executions" stroke="hsl(262, 83%, 58%)" strokeWidth={2} dot={false} name="Executions" />
            <Line type="monotone" dataKey="cpuUsage" stroke="hsl(280, 100%, 70%)" strokeWidth={2} dot={false} name="CPU %" />
            <Line type="monotone" dataKey="memoryUsage" stroke="hsl(142, 76%, 36%)" strokeWidth={2} dot={false} name="Memory %" />
          </LineChart>
        );
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar isAuthenticated onLogout={onLogout} />

      <div ref={containerRef} className="pt-20 px-4 pb-4">
        <div className="container mx-auto max-w-[1800px]">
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
                  <BreadcrumbLink asChild>
                    <Link to="/editor">Editor</Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  <BreadcrumbPage>Visualize</BreadcrumbPage>
                </BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {stats.map((stat) => (
              <Card key={stat.label} className="animate-card p-4 border-border bg-card/50 backdrop-blur-sm" style={{ opacity: 0 }}>
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg bg-secondary ${stat.color}`}>
                    <stat.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">{stat.label}</p>
                    <p className="text-xl font-bold">{stat.value}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Main Chart */}
          <Card className="animate-card border-border bg-card/50 backdrop-blur-sm mb-6" style={{ opacity: 0 }}>
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-primary" />
                <h2 className="font-semibold">Real-time Execution Metrics</h2>
                {isStreaming && (
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-green-500/10 border border-green-500/20">
                    <Zap className="w-3 h-3 text-green-500 fill-green-500 animate-pulse" />
                    <span className="text-xs font-medium text-green-500">Live Run</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Select value={chartType} onValueChange={setChartType}>
                  <SelectTrigger className="w-32 bg-input border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="line">Line Chart</SelectItem>
                    <SelectItem value="area">Area Chart</SelectItem>
                    <SelectItem value="bar">Bar Chart</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsStreaming(!isStreaming)}
                >
                  {isStreaming ? (
                    <>
                      <Pause className="w-4 h-4 mr-1" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 mr-1" />
                      Resume
                    </>
                  )}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setData([])}>
                  <RefreshCw className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <div className="p-4 h-80">
              <ResponsiveContainer width="100%" height="100%">
                {renderChart()}
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Secondary Charts */}
          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="animate-card border-border bg-card/50 backdrop-blur-sm" style={{ opacity: 0 }}>
              <div className="p-4 border-b border-border">
                <h3 className="font-semibold">Latency Distribution</h3>
              </div>
              <div className="p-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(230, 25%, 20%)" />
                    <XAxis dataKey="time" stroke="hsl(215, 20%, 65%)" fontSize={12} />
                    <YAxis stroke="hsl(215, 20%, 65%)" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(230, 25%, 10%)',
                        border: '1px solid hsl(230, 25%, 20%)',
                        borderRadius: '8px'
                      }}
                    />
                    <Bar dataKey="latency" fill="hsl(262, 83%, 58%)" radius={[4, 4, 0, 0]} name="Latency (ms)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="animate-card border-border bg-card/50 backdrop-blur-sm" style={{ opacity: 0 }}>
              <div className="p-4 border-b border-border">
                <h3 className="font-semibold">Resource Usage</h3>
              </div>
              <div className="p-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data}>
                    <defs>
                      <linearGradient id="memGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(230, 25%, 20%)" />
                    <XAxis dataKey="time" stroke="hsl(215, 20%, 65%)" fontSize={12} />
                    <YAxis stroke="hsl(215, 20%, 65%)" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'hsl(230, 25%, 10%)',
                        border: '1px solid hsl(230, 25%, 20%)',
                        borderRadius: '8px'
                      }}
                    />
                    <Area type="monotone" dataKey="memoryUsage" stroke="hsl(142, 76%, 36%)" fill="url(#memGradient)" name="Memory %" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Visualize;
