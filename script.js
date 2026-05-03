const processForm = document.getElementById('processForm');
const addProcessBtn = document.getElementById('addProcessBtn');
const runSchedulerBtn = document.getElementById('runSchedulerBtn');
const clearProcessesBtn = document.getElementById('clearProcessesBtn');
const processList = document.getElementById('processList');
const ganttChart = document.getElementById('ganttChart');
const resultTableBody = document.querySelector('#resultTable tbody');
const loader = document.getElementById('loader');
const predictBtn = document.getElementById('predictBtn');
const recommendationText = document.getElementById('recommendationText');
const themeToggle = document.getElementById('themeToggle');

const predictCount = document.getElementById('predictCount');
const predictBurst = document.getElementById('predictBurst');
const predictPriorityCount = document.getElementById('predictPriorityCount');

let processes = [];

function showLoader(show) {
  loader.classList.toggle('hidden', !show);
}

function validateInput(value) {
  return value !== '' && value !== null && !Number.isNaN(Number(value));
}

function refreshProcessList() {
  processList.innerHTML = '';
  processes.forEach((process, index) => {
    const item = document.createElement('li');
    item.className = 'process-item';
    item.innerHTML = `<strong>${process.id}</strong> <span>AT:${process.arrival} BT:${process.burst}${process.priority !== null ? ' PR:' + process.priority : ''}</span>`;
    item.addEventListener('click', () => {
      processes.splice(index, 1);
      refreshProcessList();
    });
    processList.appendChild(item);
  });
}

function addProcess() {
  const id = document.getElementById('processId').value.trim();
  const arrival = document.getElementById('arrivalTime').value;
  const burst = document.getElementById('burstTime').value;
  const priorityValue = document.getElementById('priority').value;
  const priority = priorityValue === '' ? null : Number(priorityValue);

  if (!id) {
    alert('Please enter a valid Process ID.');
    return;
  }

  if (!validateInput(arrival) || !validateInput(burst) || Number(burst) <= 0) {
    alert('Please enter valid arrival and burst times.');
    return;
  }

  processes.push({
    id,
    arrival: Number(arrival),
    burst: Number(burst),
    priority,
    remaining: Number(burst),
  });

  refreshProcessList();
  processForm.reset();
  document.getElementById('arrivalTime').value = 0;
  document.getElementById('burstTime').value = 1;
}

function runScheduler() {
  if (processes.length === 0) {
    alert('Add at least one process before running the scheduler.');
    return;
  }

  const algorithm = document.getElementById('algorithm').value;
  const quantum = Number(document.getElementById('timeQuantum').value) || 2;

  showLoader(true);
  setTimeout(() => {
    const formatted = scheduleProcesses(processes, algorithm, quantum);
    renderGantt(formatted.timeline);
    renderResults(formatted.metrics);
    showLoader(false);
  }, 700);
}

function scheduleProcesses(items, algorithm, quantum) {
  const processesCopy = items.map((item, index) => ({ ...item, index }));
  let timeline = [];
  let time = 0;
  let metrics = [];

  function computeMetrics(order) {
    return order.map((segment) => {
      const proc = processesCopy.find((p) => p.id === segment.id);
      return {
        id: proc.id,
        waiting: segment.start - proc.arrival - (proc.burst - segment.durationTotal),
        turnaround: segment.end - proc.arrival,
      };
    });
  }

  switch (algorithm) {
    case 'FCFS':
      processesCopy.sort((a, b) => a.arrival - b.arrival || a.index - b.index);
      timeline = processesCopy.map((proc) => {
        const start = Math.max(time, proc.arrival);
        const end = start + proc.burst;
        time = end;
        return { id: proc.id, start, end, duration: proc.burst, durationTotal: proc.burst };
      });
      metrics = processesCopy.map((proc) => ({
        id: proc.id,
        waiting: timeline.find((item) => item.id === proc.id).start - proc.arrival,
        turnaround: timeline.find((item) => item.id === proc.id).end - proc.arrival,
      }));
      break;

    case 'SJF':
      const queueSJF = [...processesCopy];
      while (queueSJF.length > 0) {
        const available = queueSJF.filter((p) => p.arrival <= time);
        if (available.length === 0) {
          time = queueSJF[0].arrival;
          continue;
        }
        available.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival);
        const proc = available[0];
        const start = Math.max(time, proc.arrival);
        const end = start + proc.burst;
        timeline.push({ id: proc.id, start, end, duration: proc.burst, durationTotal: proc.burst });
        time = end;
        queueSJF.splice(queueSJF.indexOf(proc), 1);
      }
      metrics = processesCopy.map((proc) => ({
        id: proc.id,
        waiting: timeline.find((item) => item.id === proc.id).start - proc.arrival,
        turnaround: timeline.find((item) => item.id === proc.id).end - proc.arrival,
      }));
      break;

    case 'RR':
      const queueRR = [...processesCopy].sort((a, b) => a.arrival - b.arrival || a.index - b.index);
      const ready = [];
      time = queueRR[0].arrival;
      let completed = 0;
      const results = {};
      while (completed < queueRR.length) {
        queueRR.filter((p) => p.arrival <= time && !ready.includes(p)).forEach((p) => ready.push(p));
        if (ready.length === 0) {
          time = queueRR.find((p) => p.arrival > time)?.arrival || time;
          continue;
        }
        const proc = ready.shift();
        const slice = Math.min(proc.remaining, quantum);
        const start = time;
        const end = start + slice;
        timeline.push({ id: proc.id, start, end, duration: slice, durationTotal: proc.burst });
        proc.remaining -= slice;
        time = end;
        queueRR.filter((p) => p.arrival <= time && !ready.includes(p) && p !== proc).forEach((p) => ready.push(p));
        if (proc.remaining > 0) ready.push(proc);
        else {
          completed += 1;
          results[proc.id] = { finish: end };
        }
      }
      metrics = processesCopy.map((proc) => ({
        id: proc.id,
        waiting: results[proc.id].finish - proc.arrival - proc.burst,
        turnaround: results[proc.id].finish - proc.arrival,
      }));
      break;

    case 'Priority':
      const queuePri = [...processesCopy];
      while (queuePri.length > 0) {
        const available = queuePri.filter((p) => p.arrival <= time);
        if (available.length === 0) {
          time = queuePri[0].arrival;
          continue;
        }
        available.sort((a, b) => (a.priority ?? Number.MAX_VALUE) - (b.priority ?? Number.MAX_VALUE) || a.arrival - b.arrival);
        const proc = available[0];
        const start = Math.max(time, proc.arrival);
        const end = start + proc.burst;
        timeline.push({ id: proc.id, start, end, duration: proc.burst, durationTotal: proc.burst });
        time = end;
        queuePri.splice(queuePri.indexOf(proc), 1);
      }
      metrics = processesCopy.map((proc) => ({
        id: proc.id,
        waiting: timeline.find((item) => item.id === proc.id).start - proc.arrival,
        turnaround: timeline.find((item) => item.id === proc.id).end - proc.arrival,
      }));
      break;

    default:
      timeline = [];
      metrics = [];
  }

  return { timeline, metrics };
}

function renderGantt(timeline) {
  ganttChart.innerHTML = '';
  const colors = ['#7b5cff', '#44d8ff', '#60e2c8', '#ff8ef2', '#ff9f6f'];

  timeline.forEach((segment, index) => {
    const bar = document.createElement('div');
    bar.className = 'gantt-bar';
    bar.style.background = `linear-gradient(135deg, ${colors[index % colors.length]}, rgba(255,255,255,0.12))`;
    bar.style.flexBasis = `${segment.duration * 16}px`;
    bar.dataset.time = `${segment.start} - ${segment.end}`;
    bar.innerHTML = `<span>${segment.id}</span>`;
    ganttChart.appendChild(bar);
  });
}

function renderResults(metrics) {
  resultTableBody.innerHTML = '';
  metrics.forEach((metric) => {
    const row = document.createElement('tr');
    row.innerHTML = `<td>${metric.id}</td><td>${metric.waiting}</td><td>${metric.turnaround}</td>`;
    resultTableBody.appendChild(row);
  });
}

function predictAlgorithm() {
  const count = Number(predictCount.value);
  const avgBurst = Number(predictBurst.value);
  const priority = predictPriorityCount.value;

  if (!count || !avgBurst) {
    alert('Please enter valid values for prediction.');
    return;
  }

  let recommendation = 'FCFS';
  if (priority === 'high' && count > 3) {
    recommendation = 'Priority Scheduling';
  } else if (avgBurst <= 3 && count > 2) {
    recommendation = 'Round Robin';
  } else if (avgBurst > 5) {
    recommendation = 'SJF';
  }

  recommendationText.textContent = recommendation;
}

function toggleTheme() {
  document.body.classList.toggle('light-mode');
  const isLight = document.body.classList.contains('light-mode');
  themeToggle.textContent = isLight ? '🌙' : '☀️';
}

addProcessBtn.addEventListener('click', addProcess);
runSchedulerBtn.addEventListener('click', runScheduler);
clearProcessesBtn.addEventListener('click', () => {
  processes = [];
  refreshProcessList();
  ganttChart.innerHTML = '';
  resultTableBody.innerHTML = '';
});
predictBtn.addEventListener('click', predictAlgorithm);
themeToggle.addEventListener('click', toggleTheme);

processForm.addEventListener('submit', (event) => {
  event.preventDefault();
  addProcess();
});

renderGantt([]);
renderResults([]);
