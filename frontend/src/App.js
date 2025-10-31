import React, { useState, useEffect, useCallback } from 'react';

import './App.css';
import TaskList from './components/TaskList';
import NewTask from './components/NewTask';

function App() {
  const [tasks, setTasks] = useState([]);
  const [token, setToken] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [error, setError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchTasks = useCallback(function () {
    if (!token) {
      setError('Please login first');
      return;
    }

    setIsLoading(true);
    fetch('/api/tasks', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Failed to fetch tasks');
        }
        return response.json();
      })
      .then(function (jsonData) {
        setTasks(jsonData.tasks || []);
        setError(null);
      })
      .catch(function (err) {
        setError(err.message);
      })
      .finally(function () {
        setIsLoading(false);
      });
  }, [token]);

  useEffect(
    function () {
      if (token) {
        fetchTasks();
      }
    },
    [token, fetchTasks]
  );

  function addTaskHandler(task) {
    if (!token) {
      setError('Please login first');
      return;
    }

    setIsLoading(true);
    fetch('/api/tasks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(task),
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('Failed to add task');
        }
        return response.json();
      })
      .then(function (resData) {
        console.log('Task added:', resData);
        fetchTasks();
        setError(null);
      })
      .catch(function (err) {
        setError(err.message);
      })
      .finally(function () {
        setIsLoading(false);
      });
  }

  function handleAuth(event) {
    event.preventDefault();
    setError(null);
    setIsLoading(true);

    const endpoint = isLogin ? '/api/login' : '/api/signup';

    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    })
      .then(function (response) {
        if (!response.ok) {
          throw new Error(isLogin ? 'Invalid credentials' : 'Signup failed. Email may already exist.');
        }
        return response.json();
      })
      .then(function (data) {
        if (isLogin && data.token) {
          setToken(data.token);
          setError(null);
          console.log('Login successful, token:', data.token);
        } else if (!isLogin) {
          alert('✅ Account created successfully! Please login.');
          setIsLogin(true);
          setPassword('');
        }
      })
      .catch(function (err) {
        setError(err.message);
      })
      .finally(function () {
        setIsLoading(false);
      });
  }

  function handleLogout() {
    setToken(null);
    setTasks([]);
    setEmail('');
    setPassword('');
    setError(null);
  }

  if (!token) {
    return (
      <div className='App auth-container'>
        <div className='auth-card'>
          <div className='auth-header'>
            <h1>📝 Task Manager</h1>
            <p className='auth-subtitle'>{isLogin ? 'Welcome back!' : 'Create your account'}</p>
          </div>

          <form onSubmit={handleAuth} className='auth-form'>
            <div className='form-control'>
              <label htmlFor='email'>📧 Email</label>
              <input
                type='email'
                id='email'
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder='your.email@example.com'
                required
                disabled={isLoading}
              />
            </div>

            <div className='form-control'>
              <label htmlFor='password'>🔒 Password</label>
              <input
                type='password'
                id='password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder='Min 7 characters'
                minLength='7'
                required
                disabled={isLoading}
              />
            </div>

            {error && (
              <div className='error-message'>
                ⚠️ {error}
              </div>
            )}

            <button
              type='submit'
              className='btn btn-primary'
              disabled={isLoading}
            >
              {isLoading ? '⏳ Loading...' : (isLogin ? '🚀 Login' : '✨ Create Account')}
            </button>

            <button
              type='button'
              onClick={() => {
                setIsLogin(!isLogin);
                setError(null);
              }}
              className='btn btn-secondary'
              disabled={isLoading}
            >
              {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Login'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className='App'>
      <header className='app-header'>
        <div className='header-content'>
          <h1>📝 My Tasks</h1>
          <button onClick={handleLogout} className='btn btn-logout'>
            🚪 Logout
          </button>
        </div>
      </header>

      <main className='app-main'>
        <section className='task-input-section'>
          <h2>➕ Add New Task</h2>
          <NewTask onAddTask={addTaskHandler} isLoading={isLoading} />
        </section>

        <section className='task-list-section'>
          <div className='section-header'>
            <h2>📋 Your Tasks</h2>
            <button
              onClick={fetchTasks}
              className='btn btn-refresh'
              disabled={isLoading}
            >
              {isLoading ? '⏳ Loading...' : '🔄 Refresh'}
            </button>
          </div>

          {error && (
            <div className='error-message'>
              ⚠️ {error}
            </div>
          )}

          <TaskList tasks={tasks} />
        </section>
      </main>
    </div>
  );
}

export default App;
