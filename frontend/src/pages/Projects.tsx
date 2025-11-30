import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Plus, FolderCode, Play, Clock, Trash2, MoreVertical } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import Navbar from '@/components/Navbar';
import { animate, stagger } from 'animejs';
import { useToast } from '@/hooks/use-toast';

interface Run {
  id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  startedAt: string;
  duration?: string;
  workers: number;
}

interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  runs: Run[];
  maxRuns: number;
}

interface ProjectsProps {
  onLogout: () => void;
}

const Projects = ({ onLogout }: ProjectsProps) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { toast } = useToast();

  const fetchProjects = async () => {
    try {
      const response = await fetch('http://localhost:8080/api/projects');
      if (response.ok) {
        const data = await response.json();
        setProjects(data);
      }
    } catch (error) {
      console.error("Failed to fetch projects", error);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  useEffect(() => {
    if (containerRef.current && projects.length > 0) {
      animate(containerRef.current.querySelectorAll('.animate-card'), {
        translateY: [30, 0],
        opacity: [0, 1],
        delay: stagger(120),
        duration: 800,
        easing: 'easeOutExpo'
      });
    }
  }, [projects]);

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      toast({
        title: "Error",
        description: "Project name is required",
        variant: "destructive"
      });
      return;
    }

    try {
      const response = await fetch('http://localhost:8080/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: newProjectName,
          description: newProjectDesc,
        }),
      });

      if (response.ok) {
        const newProject = await response.json();
        setProjects(prev => [...prev, newProject]);
        setNewProjectName('');
        setNewProjectDesc('');
        setIsCreateOpen(false);

        toast({
          title: "Project Created",
          description: `${newProjectName} has been created successfully`
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create project",
        variant: "destructive"
      });
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      const response = await fetch(`http://localhost:8080/api/projects/${projectId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        setProjects(prev => prev.filter(p => p.id !== projectId));
        toast({
          title: "Project Deleted",
          description: "Project has been removed"
        });
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to delete project",
        variant: "destructive"
      });
    }
  };

  const handleOpenProject = (projectId: string) => {
    navigate('/editor', { state: { projectId } });
  };

  const getStatusColor = (status: Run['status']) => {
    switch (status) {
      case 'completed': return 'bg-green-500/20 text-green-500 border-green-500/30';
      case 'running': return 'bg-primary/20 text-primary border-primary/30';
      case 'failed': return 'bg-destructive/20 text-destructive border-destructive/30';
      default: return 'bg-muted text-muted-foreground border-border';
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar isAuthenticated onLogout={onLogout} />

      <div ref={containerRef} className="pt-20 px-4 pb-4">
        <div className="container mx-auto max-w-[1728px]">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-2xl font-bold">Projects</h1>
              <p className="text-muted-foreground mt-1 text-sm">Manage your code execution projects</p>
            </div >

            <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
              <DialogTrigger asChild>
                <Button variant="glow">
                  <Plus className="w-4 h-4 mr-2" />
                  New Project
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-card border-border">
                <DialogHeader>
                  <DialogTitle>Create New Project</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <Label>Project Name</Label>
                    <Input
                      placeholder="My Awesome Project"
                      value={newProjectName}
                      onChange={(e) => setNewProjectName(e.target.value)}
                      className="bg-input border-border"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Description</Label>
                    <Input
                      placeholder="What does this project do?"
                      value={newProjectDesc}
                      onChange={(e) => setNewProjectDesc(e.target.value)}
                      className="bg-input border-border"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-4">
                    <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
                      Cancel
                    </Button>
                    <Button variant="glow" onClick={handleCreateProject}>
                      Create Project
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog >
          </div >

          {/* Projects Grid */}
          {
            projects.length === 0 ? (
              <Card className="animate-card p-12 border-border bg-card/50 backdrop-blur-sm text-center" style={{ opacity: 0 }}>
                <FolderCode className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                <h3 className="text-xl font-semibold mb-2">No Projects Yet</h3>
                <p className="text-muted-foreground mb-6">Create your first project to get started</p>
                <Button variant="glow" onClick={() => setIsCreateOpen(true)}>
                  <Plus className="w-4 h-4 mr-2" />
                  Create Project
                </Button>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 display-flex flex-wrap">
                {projects.map((project) => (
                  <Card
                    key={project.id}
                    className="animate-card border-border bg-card/50 backdrop-blur-sm hover:border-primary/50 transition-all duration-300 group hover:scale-[1.02] hover:shadow-xl cursor-pointer"
                    style={{ opacity: 0 }}
                  >
                    <div className="p-5">
                      {/* Header */}
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-gradient-primary flex items-center justify-center group-hover:glow-primary transition-shadow">
                            <FolderCode className="w-5 h-5 text-primary-foreground" />
                          </div>
                          <div>
                            <h3 className="font-semibold">{project.name}</h3>
                            <p className="text-xs text-muted-foreground">{new Date(project.createdAt).toLocaleDateString()}</p>
                          </div>
                        </div>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreVertical className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="bg-card border-border">
                            <DropdownMenuItem onClick={() => handleOpenProject(project.id)}>
                              <Play className="w-4 h-4 mr-2" />
                              Open in Editor
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDeleteProject(project.id)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {/* Description */}
                      <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                        {project.description || 'No description'}
                      </p>

                      {/* Runs Progress */}
                      <div className="mb-4">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs text-muted-foreground">Runs Used</span>
                          <span className="text-xs font-mono text-primary">
                            {project.runs ? project.runs.length : 0}/{project.maxRuns}
                          </span>
                        </div>
                        <Progress
                          value={project.runs ? (project.runs.length / project.maxRuns) * 100 : 0}
                          className="h-1.5"
                        />
                      </div>

                      {/* Recent Runs */}
                      <div className="space-y-2">
                        <span className="text-xs text-muted-foreground">Recent Runs</span>
                        {!project.runs || project.runs.length === 0 ? (
                          <p className="text-xs text-muted-foreground/60 py-2">No runs yet</p>
                        ) : (
                          <div className="space-y-1.5">
                            {project.runs.slice(-3).reverse().map((run) => (
                              <div
                                key={run.id}
                                className="flex items-center justify-between text-xs p-2 rounded-md bg-secondary/50"
                              >
                                <div className="flex items-center gap-2">
                                  <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${getStatusColor(run.status)}`}>
                                    {run.status}
                                  </Badge>
                                  <span className="text-muted-foreground">{run.workers}w</span>
                                </div>
                                <div className="flex items-center gap-1 text-muted-foreground">
                                  <Clock className="w-3 h-3" />
                                  {run.duration || '-'}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="mt-4 pt-4 border-t border-border flex justify-end">
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => handleOpenProject(project.id)}
                          disabled={project.runs && project.runs.length >= project.maxRuns}
                        >
                          <Play className="w-4 h-4 mr-2" />
                          {project.runs && project.runs.length >= project.maxRuns ? 'Run Limit Reached' : 'Open Project'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )
          }
        </div >
      </div >
    </div >
  );
};

export default Projects;
