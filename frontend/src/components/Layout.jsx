import React from 'react';
import Sidebar from './Sidebar';
import { Outlet } from 'react-router-dom';

const Layout = ({ role }) => {
  return (
    <div className="flex min-h-screen flex-col bg-slate-100 md:flex-row">
      {/* Sidebar */}
      <Sidebar role={role} />

      {/* Main Content */}
      <main className="flex-1 min-w-0 overflow-y-auto bg-slate-100 p-4 md:p-6">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;