import React, { useState } from 'react';

import './NewTask.css';

function NewTask(props) {
  const [enteredTitle, setEnteredTitle] = useState('');
  const [enteredText, setEnteredText] = useState('');

  function submitForm(event) {
    event.preventDefault();
    if (
      enteredTitle &&
      enteredTitle.trim().length > 0 &&
      enteredText &&
      enteredText.trim().length > 0
    ) {
      props.onAddTask({ title: enteredTitle, text: enteredText });
      setEnteredTitle('');
      setEnteredText('');
    }
  }

  return (
    <form onSubmit={submitForm} className='new-task-form'>
      <div className='form-control'>
        <label htmlFor='title'>📌 Task Title</label>
        <input
          type='text'
          id='title'
          onChange={(event) => setEnteredTitle(event.target.value)}
          value={enteredTitle}
          placeholder='Enter task title...'
          disabled={props.isLoading}
        />
      </div>
      <div className='form-control'>
        <label htmlFor='text'>📝 Description</label>
        <textarea
          id='text'
          rows='3'
          onChange={(event) => setEnteredText(event.target.value)}
          value={enteredText}
          placeholder='Enter task description...'
          disabled={props.isLoading}
        />
      </div>
      <button
        type='submit'
        className='btn btn-primary'
        disabled={props.isLoading}
      >
        {props.isLoading ? '⏳ Adding...' : '➕ Add Task'}
      </button>
    </form>
  );
}

export default NewTask;
