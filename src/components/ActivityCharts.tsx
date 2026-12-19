import LineChart from "./LineChart";
import { SectionContainer } from "./ui";
import { type ProcessedChartData, hasValidData } from "../utils";

interface ActivityChartsProps {
  chartData: ProcessedChartData;
}

const ActivityCharts = ({ chartData }: ActivityChartsProps) => {
  const { labels, xUnit = "km", speedData, hrData, altitudeData, cadenceData, powerData, temperatureData } = chartData;

  const xAxis = { labels, xUnit, xAxisLabel: xUnit === "min" ? "Elapsed time (min)" : "Distance (km)" };

  return (
    <>
      {hasValidData(speedData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={speedData} title="Speed" yAxisLabel="Speed (km/h)" unit="km/h" />
        </SectionContainer>
      )}

      {hasValidData(hrData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={hrData} title="Heart Rate" yAxisLabel="Heart Rate (bpm)" unit="bpm" />
        </SectionContainer>
      )}

      {hasValidData(altitudeData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={altitudeData} title="Altitude" yAxisLabel="Altitude (m)" unit="m" />
        </SectionContainer>
      )}

      {hasValidData(cadenceData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={cadenceData} title="Cadence" yAxisLabel="Cadence (rpm)" unit="rpm" />
        </SectionContainer>
      )}

      {hasValidData(powerData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={powerData} title="Power" yAxisLabel="Power (W)" unit="W" />
        </SectionContainer>
      )}

      {hasValidData(temperatureData) && (
        <SectionContainer spacing="compact">
          <LineChart {...xAxis} data={temperatureData} title="Temperature" yAxisLabel="Temperature (°C)" unit="°C" />
        </SectionContainer>
      )}
    </>
  );
};

export default ActivityCharts;
