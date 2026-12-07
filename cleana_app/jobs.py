"""Hintergrund-Aufgaben mit Fortschritt und Protokoll für die Oberfläche."""
import threading
import time
import uuid

_jobs = {}
_lock = threading.Lock()


class Job:
    def __init__(self, title):
        self.id = uuid.uuid4().hex[:12]
        self.title = title
        self.status = "running"   # running | done | error
        self.progress = 0.0
        self.log = []
        self.result = None
        self.started = time.time()
        self.finished = None

    def line(self, text):
        self.log.append(text)
        if len(self.log) > 2000:
            self.log = self.log[-2000:]

    def to_dict(self, since=0):
        return {
            "id": self.id, "title": self.title, "status": self.status,
            "progress": round(self.progress, 3), "log": self.log[since:],
            "logLen": len(self.log), "result": self.result,
            "started": self.started, "finished": self.finished,
        }


def start(title, fn, *args, **kwargs):
    job = Job(title)
    with _lock:
        _jobs[job.id] = job
        # alte Jobs aufräumen
        if len(_jobs) > 60:
            for k in sorted(_jobs, key=lambda k: _jobs[k].started)[:20]:
                if _jobs[k].status != "running":
                    _jobs.pop(k, None)

    def runner():
        try:
            res = fn(job, *args, **kwargs)
            if job.result is None:
                job.result = res
            if job.status == "running":
                job.status = "done"
        except Exception as ex:  # noqa
            job.line(f"Fehler: {ex}")
            job.status = "error"
        job.progress = 1.0
        job.finished = time.time()

    threading.Thread(target=runner, daemon=True).start()
    return job


def get(job_id):
    return _jobs.get(job_id)


def running():
    return [j.to_dict(len(j.log)) for j in _jobs.values() if j.status == "running"]
