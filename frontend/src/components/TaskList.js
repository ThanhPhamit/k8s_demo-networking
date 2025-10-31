import React from 'react';

import './TaskList.css';

function TaskList(props) {
  if (!props.tasks || props.tasks.length === 0) {
    return (
      <div className='empty-state'>
        <div className='empty-icon'>📭</div>
        <h3>No tasks yet!</h3>
        <p>Add your first task to get started.</p>
      </div>
    );
  }

  return (
    <ul className='task-list'>
      {props.tasks.map((task, index) => (
        <li key={task.title + index} className='task-item'>
          <div className='task-icon'>✅</div>
          <div className='task-content'>
            <h3>{task.title}</h3>
            <p>{task.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default TaskList;
