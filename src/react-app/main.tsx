import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Login from './Login';
import Register from './Register';
import ForgotPassword from './ForgotPassword';
import Admin from './Admin';
import Member from './Member';
import './style.css';

function AdminRoute() {
  const [data,setData] = useState<any>(null); const [error,setError] = useState('');
  useEffect(()=>{ fetch('/api/admin/overview').then(async r=>{if(!r.ok) throw new Error('请先登录管理员账号'); return r.json();}).then(setData).catch(e=>setError(e.message)); },[]);
  if(error) return <Navigate to="/login" replace/>; if(!data) return null;
  return <Admin {...data}/>;
}
function MemberRoute() {
  const [data,setData] = useState<any>(null); const [error,setError] = useState('');
  useEffect(()=>{ fetch('/api/member/data').then(async r=>{if(!r.ok) throw new Error('请先登录'); return r.json();}).then(setData).catch(e=>setError(e.message)); },[]);
  if(error) return <Navigate to="/login" replace/>; if(!data) return null;
  return <Member {...data}/>;
}
function Home(){const [path,setPath]=useState<string|null>(null);useEffect(()=>{fetch('/api/auth/me').then(r=>r.ok?r.json():null).then(d=>setPath(d?.user?.role==='ADMIN'?'/admin':d?.user?'/member':'/login')).catch(()=>setPath('/login'));},[]);return path?<Navigate to={path} replace/>:null;}
function App(){return <BrowserRouter><Routes><Route path="/" element={<Home/>}/><Route path="/login" element={<Login/>}/><Route path="/register" element={<Register/>}/><Route path="/forgot-password" element={<ForgotPassword/>}/><Route path="/admin" element={<AdminRoute/>}/><Route path="/member" element={<MemberRoute/>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes></BrowserRouter>}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
