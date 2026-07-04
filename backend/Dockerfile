FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn clean package -DskipTests

FROM eclipse-temurin:17-jre-jammy
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
COPY --from=build /app/src/main/resources/application.properties ./application.properties
# Create directory for python scripts
RUN mkdir -p python_scripts
# Install Python
RUN apt-get update && apt-get install -y python3
COPY python_scripts ./python_scripts

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
