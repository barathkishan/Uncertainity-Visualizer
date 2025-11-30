import { useState } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Projects from "./pages/Projects";
import Editor from "./pages/Editor";
import Visualize from "./pages/Visualize";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const handleLogin = () => setIsAuthenticated(true);
  const handleLogout = () => setIsAuthenticated(false);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Landing onLogin={handleLogin} />} />
            <Route
              path="/auth"
              element={
                isAuthenticated ?
                  <Navigate to="/projects" replace /> :
                  <Auth onLogin={handleLogin} />
              }
            />
            <Route
              path="/projects"
              element={
                isAuthenticated ?
                  <Projects onLogout={handleLogout} /> :
                  <Navigate to="/auth" replace />
              }
            />
            <Route
              path="/editor"
              element={
                isAuthenticated ?
                  <Editor onLogout={handleLogout} /> :
                  <Navigate to="/auth" replace />
              }
            />
            <Route
              path="/visualize"
              element={
                isAuthenticated ?
                  <Visualize onLogout={handleLogout} /> :
                  <Navigate to="/auth" replace />
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
