import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Task, initialTasks } from "@/types/task";
import TaskForm from "@/components/TaskForm";
import TaskCard from "@/components/TaskCard";
import { BookOpen, ClipboardList } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { createTask, deleteTask, getTasks, updateTask } from "@/lib/api";
import { clearSession } from "@/lib/auth";

const Index = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const { toast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const data = await getTasks();
        if (!cancelled) {
          setTasks(data);
        }
      } catch (e) {
        // If auth is missing/expired, redirect to login.
        // Otherwise, if backend isn't running yet, keep the demo usable.
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : "";
          const looksLikeAuth = /authorization|token|expired/i.test(msg);

          if (looksLikeAuth) {
            clearSession();
            toast({
              title: "Session expired",
              description: "Please sign in again.",
              variant: "destructive",
            });
            navigate("/login", { replace: true });
            return;
          }

          setTasks(initialTasks);
          toast({
            title: "Backend not reachable",
            description:
              "Using demo tasks. Start the FastAPI server to persist tasks in the database.",
            variant: "destructive",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [toast]);

  // CREATE - Add a new task
  const handleAddTask = (title: string, description: string) => {
    (async () => {
      try {
        const created = await createTask({ title, description });
        setTasks((prev) => [...prev, created]);
        toast({
          title: "Task Added",
          description: `"${title}" has been added to your tasks.`,
        });
      } catch {
        toast({
          title: "Failed to add task",
          description: "Backend error. Make sure FastAPI is running and you're signed in.",
          variant: "destructive",
        });
      }
    })();
  };

  // UPDATE - Edit an existing task
  const handleUpdateTask = (id: string, title: string, description: string) => {
    (async () => {
      try {
        const updated = await updateTask(id, { title, description });
        setTasks((prev) =>
          prev.map((task) => (task.id === id ? updated : task))
        );
        toast({
          title: "Task Updated",
          description: `"${title}" has been updated.`,
        });
      } catch {
        toast({
          title: "Failed to update task",
          description: "Backend error. Make sure FastAPI is running and you're signed in.",
          variant: "destructive",
        });
      }
    })();
  };

  // DELETE - Remove a task
  const handleDeleteTask = (id: string) => {
    const taskToDelete = tasks.find((task) => task.id === id);

    (async () => {
      try {
        await deleteTask(id);
        setTasks((prev) => prev.filter((task) => task.id !== id));
        toast({
          title: "Task Deleted",
          description: `"${taskToDelete?.title}" has been removed.`,
          variant: "destructive",
        });
      } catch {
        toast({
          title: "Failed to delete task",
          description: "Backend error. Make sure FastAPI is running and you're signed in.",
          variant: "destructive",
        });
      }
    })();
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card shadow-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <BookOpen className="h-8 w-8 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-foreground">
                Student Task Manager
              </h1>
              <p className="text-muted-foreground text-sm md:text-base">
                Simple CRUD Demo
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* CREATE Section */}
          <div className="lg:col-span-1">
            <div className="sticky top-8">
              <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
                <span className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold">
                  C
                </span>
                Create Task
              </h2>
              <TaskForm onAddTask={handleAddTask} />
            </div>
          </div>

          {/* READ, UPDATE, DELETE Section */}
          <div className="lg:col-span-2">
            <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-primary" />
              Your Tasks ({tasks.length})
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                Read • Update • Delete
              </span>
            </h2>

            {tasks.length === 0 ? (
              <div className="text-center py-12 bg-card rounded-lg border-2 border-dashed">
                <ClipboardList className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
                <p className="text-muted-foreground">
                  No tasks yet. Add your first task!
                </p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {tasks.map((task) => (
                  <div key={task.id} className="animate-fade-in">
                    <TaskCard
                      task={task}
                      onUpdate={handleUpdateTask}
                      onDelete={handleDeleteTask}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* CRUD Legend */}
        <div className="mt-12 p-4 bg-card rounded-lg border">
          <h3 className="font-semibold text-foreground mb-3">CRUD Operations:</h3>
          <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 bg-primary text-primary-foreground rounded flex items-center justify-center text-xs font-bold">
                C
              </span>
              <span className="text-muted-foreground">Create - Add new tasks</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 bg-secondary text-secondary-foreground rounded flex items-center justify-center text-xs font-bold">
                R
              </span>
              <span className="text-muted-foreground">Read - View all tasks</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 bg-warning text-warning-foreground rounded flex items-center justify-center text-xs font-bold">
                U
              </span>
              <span className="text-muted-foreground">Update - Edit tasks</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 bg-destructive text-destructive-foreground rounded flex items-center justify-center text-xs font-bold">
                D
              </span>
              <span className="text-muted-foreground">Delete - Remove tasks</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Index;
