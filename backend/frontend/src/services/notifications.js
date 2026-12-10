export function notify(message){
  window.dispatchEvent(new CustomEvent("timetable-notification",{detail:String(message??"Operation completed.")}));
}
