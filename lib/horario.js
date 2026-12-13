// Horario de atención de FLAKS: lunes a viernes de 9:00 a 18:00, hora de Argentina (UTC-3, sin horario de verano).
// Los feriados no se contemplan. El mismo criterio está en public/js/main.js y en flaksbot/widget/widget.js.
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'short', hour: 'numeric', hourCycle: 'h23' });

function enHorario(date = new Date()) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return !['Sat', 'Sun'].includes(p.weekday) && Number(p.hour) >= 9 && Number(p.hour) < 18;
}

module.exports = { enHorario };
