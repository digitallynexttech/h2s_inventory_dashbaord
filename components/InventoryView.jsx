'use client';

import { useContext, useEffect } from 'react';
import { WorkspaceContext } from './workspace-context.js';

export default function InventoryView({ view }) {
  const controller = useContext(WorkspaceContext);
  useEffect(() => {
    if (!controller) return;
    void controller.render(view);
    return () => controller.clearView();
  }, [controller, view]);
  return <section id="viewContainer" aria-label="Inventory records"></section>;
}
