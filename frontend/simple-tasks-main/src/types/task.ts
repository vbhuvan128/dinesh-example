export interface Task {
  id: string;
  title: string;
  description: string;
}

// Placeholder data - can be easily replaced with API calls later
export const initialTasks: Task[] = [
  {
    id: "1",
    title: "Complete Math Homework",
    description: "Finish exercises from chapter 5 on quadratic equations"
  },
  {
    id: "2",
    title: "Read History Chapter",
    description: "Read pages 45-60 about the Industrial Revolution"
  },
  {
    id: "3",
    title: "Prepare Science Project",
    description: "Gather materials for the volcano experiment"
  }
];
