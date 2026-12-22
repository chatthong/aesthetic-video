import { createRoot } from "react-dom/client"
import { TooltipProvider } from "@/components/ui/tooltip"
import { App } from "./app"

// The page's one start. It is apart from the app so that the app can be changed while the page is
// open (a change to app.tsx swaps the app in place, and does not start a second one).
createRoot(document.getElementById("root")!).render(
  // (the "?" beside a control shows its words through this)
  <TooltipProvider>
    <App />
  </TooltipProvider>,
)
