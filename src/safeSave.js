// safeSave.js - Saves a return, goods received or write-off only once, and
// checks what happened after a lost connection
import { useRef, useState } from "react";
import { PosApiError, getJson, postJson } from "./posApi";

const SAVE_TIMEOUT_MS = 30000;
const CHECK_TIMEOUT_MS = 10000;
const RECHECK_DELAY_MS = 2000;
// A double click on Continue must not also press Save in the same place
const CONFIRM_DELAY_MS = 600;

// Loads a list for a check. Anything else than a list is an error, so an
// unclear reply never looks like "nothing was saved".
export const loadCheckedList = async (path) => {
  const list = await getJson(path, {
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  if (!Array.isArray(list)) throw new PosApiError("The server sent no list.", 0);
  return list;
};

export const getLastId = (records) =>
  Math.max(0, ...records.map((record) => record.id));

// A save without a clear answer is kept on this computer, so closing the
// window or the app cannot hide that it may be saved
const storageKey = (key) => `pendingSave-${key}`;

const readPending = (key) => {
  try {
    return JSON.parse(localStorage.getItem(storageKey(key)));
  } catch {
    return null;
  }
};

const clearPending = (key) => localStorage.removeItem(storageKey(key));

// Sends the request once and never again by itself. Throws an error with
// "unknown" set when the record may be saved without us knowing.
const saveOnce = async ({ key, path, body, note }) => {
  localStorage.setItem(storageKey(key), JSON.stringify(note));
  try {
    const saved = await postJson(path, body, { timeoutMs: SAVE_TIMEOUT_MS });
    if (!saved) throw new PosApiError("The server sent an empty reply.", 0);
    clearPending(key);
    return saved;
  } catch (error) {
    if (error.status >= 400 && error.status < 500) {
      clearPending(key); // the server refused it
    } else {
      error.unknown = true;
    }
    throw error;
  }
};

// The steps of a save window: form, confirm, then done. After a lost
// connection: unknown, then found.
// keyName: names the record, so its unclear save is found again
// path: the POST path
// name: such as "return", used in the messages
// prepare: loads the newest data before saving and gives { body, note }, or
//   { problem } when the form must be checked again
// findSaved: gets the note and gives the records that may be this save
// reload: loads the data of the form again
export const useSafeSave = ({ keyName, path, name, prepare, findSaved, reload }) => {
  const [stage, setStage] = useState(() =>
    readPending(keyName) ? "unknown" : "form"
  );
  const [error, setError] = useState(() =>
    readPending(keyName)
      ? `An earlier ${name} got no answer from the server. ` +
        "Check if it was saved before you continue."
      : ""
  );
  const [busy, setBusy] = useState(false);
  // Locks at once; the disabled buttons only appear after the next redraw
  const busyRef = useRef(false);
  const confirmShownRef = useRef(0);
  const changedRef = useRef(false);
  const [found, setFound] = useState([]);
  const [result, setResult] = useState(null);

  const runOnce = async (action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const backToForm = async (message) => {
    setStage("form");
    setError(message);
    await reload();
  };

  const showConfirm = () => {
    confirmShownRef.current = Date.now();
    setError("");
    setStage("confirm");
  };

  const save = () => {
    if (Date.now() - confirmShownRef.current < CONFIRM_DELAY_MS) return;
    runOnce(async () => {
      setError("");
      let prepared;
      try {
        prepared = await prepare();
      } catch (err) {
        setError(`Nothing was sent. ${err.message}`);
        return;
      }
      if (prepared.problem) {
        changedRef.current = true;
        await backToForm(`Nothing was saved. ${prepared.problem}`);
        return;
      }
      try {
        const saved = await saveOnce({ key: keyName, path, ...prepared });
        changedRef.current = true;
        setResult(saved);
        setStage("done");
      } catch (err) {
        changedRef.current = true;
        if (err.unknown) {
          setStage("unknown");
          setError(
            `${err.message}\nThe ${name} may already be saved. ` +
              "Check before trying again."
          );
        } else {
          await backToForm(`The ${name} was not saved. ${err.message}`);
        }
      }
    });
  };

  const check = () =>
    runOnce(async () => {
      try {
        const note = readPending(keyName);
        let records = await findSaved(note);
        if (records.length === 0) {
          // The first request may still be running on the server, so look again
          await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
          records = await findSaved(note);
        }
        setFound(records);
        setError("");
        setStage("found");
      } catch (err) {
        setError(
          `${err.message}\nIt is still not known if the ${name} was saved. ` +
            "Do not save it again yet."
        );
      }
    });

  // Staff found the record in the list
  const accept = (saved) => {
    clearPending(keyName);
    changedRef.current = true;
    setError("");
    setResult(saved);
    setStage("done");
  };

  // Staff looked at the list and say it is not there
  const tryAgain = () =>
    runOnce(async () => {
      clearPending(keyName);
      changedRef.current = true;
      await backToForm("");
    });

  return {
    stage,
    error,
    setError,
    busy,
    found,
    result,
    getNote: () => readPending(keyName),
    hasChanged: () => changedRef.current,
    showConfirm,
    showForm: () => {
      setError("");
      setStage("form");
    },
    save,
    check,
    accept,
    tryAgain,
  };
};

// Enter held down must not go through the next step by itself
export const ignoreHeldEnter = (e) => {
  if (e.key === "Enter" && e.repeat) e.preventDefault();
};
